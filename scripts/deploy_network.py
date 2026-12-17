"""Read-only Dataverse connectivity checks and a process-local DNS fallback.

TLS remains end-to-end: only CONNECT's destination changes, never the TLS hostname.
No OS DNS/proxy settings are modified. Never retries a deployment or a write.
"""
from contextlib import contextmanager
import ipaddress
import json
import os
import re
import select
import shutil
import socket
import socketserver
import ssl
import subprocess
import threading
from urllib.parse import quote, unquote, urlsplit
import base64

HOST = 'org1f690222.crm5.dynamics.com'
URL = f'https://{HOST}/api/data/v9.2/WhoAmI'
PROXY_KEYS = ('HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'http_proxy', 'https_proxy', 'all_proxy')


def probe(env, *, address=None, direct=False):
    command = ['curl', '-q', '--silent', '--output', os.devnull, '--write-out', '%{http_code}',
               '--connect-timeout', '5', '--max-time', '15']
    if address:
        command += ['--connect-to', f'{HOST}:443:{address}:443']
    if direct:
        command += ['--noproxy', '*']
    result = subprocess.run(command + [URL], env=env, capture_output=True, text=True, timeout=20)
    # WhoAmI requires credentials; 401 proves DNS, CONNECT and certificate validation worked.
    return result.returncode == 0 and result.stdout.strip() == '401'


def public_addresses(env):
    result = subprocess.run(
        ['curl', '-q', '--fail', '--silent', '--show-error', '--max-time', '15',
         'https://dns.google/resolve?name=' + quote(HOST) + '&type=A'],
        env=env, capture_output=True, text=True, timeout=20)
    if result.returncode:
        raise RuntimeError('Network preflight failed: cannot resolve the public Dataverse address over HTTPS. Check your proxy/network.')
    try:
        data = json.loads(result.stdout)
        if data.get('Status') != 0:
            raise ValueError('DNS lookup failed')
        addresses = []
        for answer in data.get('Answer', []):
            if answer.get('type') == 1:
                address = ipaddress.ip_address(answer['data'])
                if address.version == 4 and address.is_global and str(address) not in addresses:
                    addresses.append(str(address))
        if not addresses:
            raise ValueError('No public IPv4 addresses')
        return addresses[:3]
    except (ValueError, KeyError, TypeError):
        raise RuntimeError('Network preflight failed: no valid public Dataverse IPv4 address was returned.') from None


def upstream_proxy(env):
    value = next((env[key] for key in ('HTTPS_PROXY', 'https_proxy', 'ALL_PROXY', 'all_proxy') if env.get(key)), '')
    if not value:
        return None
    proxy = urlsplit(value)
    if proxy.scheme not in ('http', 'https') or not proxy.hostname:
        raise ValueError('Automatic fallback supports HTTP/HTTPS proxies only.')
    return proxy


def connect_upstream(proxy):
    connection = socket.create_connection((proxy.hostname, proxy.port or (443 if proxy.scheme == 'https' else 80)), timeout=15)
    if proxy.scheme == 'https':
        try:
            connection = ssl.create_default_context().wrap_socket(connection, server_hostname=proxy.hostname)
        except Exception:
            connection.close()
            raise
    return connection


def make_handler(address, proxy, direct_target):
    class Tunnel(socketserver.BaseRequestHandler):
        def handle(self):
            upstream = None
            try:
                self.request.settimeout(15)
                data = b''
                while b'\r\n\r\n' not in data:
                    part = self.request.recv(4096)
                    if not part:
                        return
                    data += part
                    if len(data) > 32768:
                        raise ValueError('CONNECT header too large')
                header, remainder = data.split(b'\r\n\r\n', 1)
                method, authority, _ = header.split(b'\r\n', 1)[0].decode('ascii').split()
                if method != 'CONNECT' or not re.fullmatch(r'[A-Za-z0-9.-]+:443', authority):
                    raise ValueError('Only HTTPS CONNECT is supported')
                hostname = authority.rsplit(':', 1)[0].lower()
                target = f'{address}:443' if hostname == HOST else authority
                via = None if hostname == HOST and direct_target else proxy
                if via is None:
                    upstream = socket.create_connection((target.rsplit(':', 1)[0], 443), timeout=15)
                    self.request.sendall(b'HTTP/1.1 200 Connection Established\r\n\r\n')
                else:
                    upstream = connect_upstream(via)
                    request = f'CONNECT {target} HTTP/1.1\r\nHost: {target}\r\n'
                    if via.username is not None:
                        credentials = unquote(via.username) + ':' + unquote(via.password or '')
                        request += 'Proxy-Authorization: Basic ' + base64.b64encode(credentials.encode()).decode() + '\r\n'
                    upstream.sendall((request + '\r\n').encode('ascii'))
                    response = b''
                    while b'\r\n\r\n' not in response:
                        part = upstream.recv(4096)
                        if not part:
                            raise OSError('Proxy closed the connection')
                        response += part
                        if len(response) > 32768:
                            raise ValueError('Proxy response too large')
                    if response.split(b'\r\n', 1)[0].split()[1] != b'200':
                        raise OSError('Proxy rejected CONNECT')
                    self.request.sendall(response)
                if remainder:
                    upstream.sendall(remainder)
                upstream.settimeout(None)
                self.request.settimeout(None)
                streams = (self.request, upstream)
                # PublishAllXml can run for minutes without producing any response bytes.
                while True:
                    pending = [stream for stream in streams if isinstance(stream, ssl.SSLSocket) and stream.pending()]
                    ready = pending or select.select(streams, [], [], 900)[0]
                    if not ready:
                        return
                    for source in ready:
                        chunk = source.recv(65536)
                        if not chunk:
                            return
                        (upstream if source is self.request else self.request).sendall(chunk)
            except (OSError, ValueError, IndexError):
                try:
                    self.request.sendall(b'HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\n\r\n')
                except OSError:
                    pass
            finally:
                if upstream is not None:
                    upstream.close()
    return Tunnel


class TunnelServer(socketserver.ThreadingTCPServer):
    daemon_threads = True
    block_on_close = False

    def handle_error(self, request, client_address):
        # Never print raw CONNECT headers, which can contain proxy credentials.
        pass


@contextmanager
def deployment_network(env):
    if not shutil.which('curl'):
        raise RuntimeError('Network preflight requires curl. Install curl and retry.')
    # curl and .NET can choose different values when uppercase/lowercase proxy
    # variables conflict. Probe the exact environment passed to the .NET child.
    env = dict(env)
    selected = next((env[key] for key in ('HTTPS_PROXY', 'https_proxy', 'ALL_PROXY', 'all_proxy') if env.get(key)), None)
    if selected:
        env['HTTPS_PROXY'] = env['https_proxy'] = selected
    if 'NO_PROXY' in env or 'no_proxy' in env:
        bypass = env.get('NO_PROXY', env.get('no_proxy', ''))
        env['NO_PROXY'] = env['no_proxy'] = bypass
    print('Checking Dataverse HTTPS connectivity…', flush=True)
    if probe(env):
        print('Dataverse HTTPS preflight passed.', flush=True)
        yield dict(env)
        return
    print('Normal route failed. Checking a public-DNS route with TLS verification enabled…', flush=True)
    try:
        proxy = upstream_proxy(env)
    except ValueError:
        raise RuntimeError('Your proxy scheme is unsupported by the automatic fallback. Configure an HTTP/HTTPS proxy and retry.') from None
    address = None
    direct = False
    routed_env = dict(env, NO_PROXY='', no_proxy='')
    for candidate in public_addresses(env):
        if proxy is not None and probe(routed_env, address=candidate):
            address = candidate
            break
        if probe(env, address=candidate, direct=True):
            address, direct = candidate, True
            break
    if address is None:
        raise RuntimeError('Dataverse is unreachable over both normal and public-DNS routes. No deployment started; check network access and retry.')
    server = TunnelServer(('127.0.0.1', 0), make_handler(address, proxy, direct))
    worker = threading.Thread(target=server.serve_forever, daemon=True)
    worker.start()
    local_proxy = 'http://127.0.0.1:' + str(server.server_address[1])
    routed_env.update({key: local_proxy for key in PROXY_KEYS})
    try:
        if not probe(routed_env):
            raise RuntimeError('Process-local Dataverse route verification failed. No deployment started.')
        print('Using verified process-local Dataverse DNS fallback; system settings unchanged.', flush=True)
        yield routed_env
    finally:
        server.shutdown()
        server.server_close()
        worker.join(timeout=2)

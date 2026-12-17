"""Offline tests of routing, cleanup and payload preservation. No cloud authentication/writes."""
from contextlib import contextmanager
import json
from pathlib import Path
import socket
import socketserver
import sys
import threading
import unittest
from unittest.mock import patch
from urllib.parse import urlsplit
from types import SimpleNamespace
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import deploy_network as network


@contextmanager
def serving(handler):
    server = network.TunnelServer(('127.0.0.1', 0), handler)
    worker = threading.Thread(target=server.serve_forever, daemon=True)
    worker.start()
    try:
        yield server.server_address
    finally:
        server.shutdown()
        server.server_close()
        worker.join(timeout=2)


class NetworkTests(unittest.TestCase):
    def test_healthy_route_normalizes_child_proxy_without_mutating_parent(self):
        original = {'https_proxy': 'http://127.0.0.1:1234'}
        with patch.object(network, 'probe', return_value=True), patch.object(network, 'public_addresses') as dns:
            with network.deployment_network(original) as routed:
                self.assertEqual(routed['https_proxy'], original['https_proxy'])
                self.assertEqual(routed['HTTPS_PROXY'], original['https_proxy'])
                self.assertNotIn('HTTPS_PROXY', original)
            dns.assert_not_called()

    def test_dns_answer_requires_public_addresses_and_success_status(self):
        answers = [{'type': 1, 'data': '198.18.0.1'}, {'type': 1, 'data': '127.0.0.1'},
                   {'type': 1, 'data': '4.192.254.72'}, {'type': 1, 'data': '4.192.254.72'}]
        result = SimpleNamespace(returncode=0, stdout=json.dumps({'Status': 0, 'Answer': answers}))
        with patch.object(network.subprocess, 'run', return_value=result):
            self.assertEqual(network.public_addresses({}), ['4.192.254.72'])
            result.stdout = json.dumps({'Status': 3, 'Answer': answers})
            with self.assertRaises(RuntimeError):
                network.public_addresses({})

    def test_failed_routes_never_start_a_tunnel(self):
        with patch.object(network, 'probe', return_value=False), \
             patch.object(network, 'public_addresses', return_value=['4.192.254.72']), \
             patch.object(network, 'TunnelServer') as server:
            with self.assertRaises(RuntimeError):
                with network.deployment_network({}):
                    self.fail('Unreachable route must not proceed to deployment')
            server.assert_not_called()

    def test_fallback_only_changes_child_environment_and_closes_listener(self):
        original = {'https_proxy': 'http://127.0.0.1:1234', 'NOVA_API_KEY': 'test'}
        with patch.object(network, 'probe', side_effect=[False, True, True]), \
             patch.object(network, 'public_addresses', return_value=['4.192.254.72']):
            with network.deployment_network(original) as routed:
                endpoint = urlsplit(routed['HTTPS_PROXY'])
                self.assertEqual(endpoint.hostname, '127.0.0.1')
                self.assertEqual(routed['NOVA_API_KEY'], 'test')
                self.assertEqual(original['https_proxy'], 'http://127.0.0.1:1234')
            with socket.socket() as connection:
                self.assertNotEqual(connection.connect_ex((endpoint.hostname, endpoint.port)), 0)

    def test_connect_rewrites_only_destination_and_preserves_tunneled_bytes(self):
        observed = []
        class EchoProxy(socketserver.BaseRequestHandler):
            def handle(self):
                data = b''
                while b'\r\n\r\n' not in data:
                    data += self.request.recv(4096)
                observed.append(data)
                self.request.sendall(b'HTTP/1.1 200 Connection Established\r\n\r\n')
                self.request.sendall(self.request.recv(4096))
        with serving(EchoProxy) as upstream:
            proxy = urlsplit(f'http://user:secret@{upstream[0]}:{upstream[1]}')
            with serving(network.make_handler('4.192.254.72', proxy, False)) as local:
                with socket.create_connection(local, timeout=2) as connection:
                    connection.sendall(f'CONNECT {network.HOST}:443 HTTP/1.1\r\n\r\n'.encode())
                    reply = connection.recv(4096)
                    self.assertIn(b'200 Connection Established', reply)
                    # Representative opaque TLS bytes must pass through without modification.
                    payload = b'\x16\x03\x01opaque-tls-client-hello'
                    connection.sendall(payload)
                    self.assertEqual(connection.recv(4096), payload)
        self.assertIn(b'CONNECT 4.192.254.72:443 HTTP/1.1', observed[0])
        self.assertIn(b'Proxy-Authorization: Basic ', observed[0])
        self.assertNotIn(network.HOST.encode(), observed[0])


if __name__ == '__main__':
    unittest.main()

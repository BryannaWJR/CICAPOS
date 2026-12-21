using Microsoft.Identity.Client;
using Microsoft.PowerPlatform.Dataverse.Client;

namespace CICAPOS.Register;

internal static class DeployAuthentication
{
    static string Env(string name, string fallback = "") =>
        string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable(name)) ? fallback : Environment.GetEnvironmentVariable(name)!;

    public static async Task<ServiceClient> ConnectAsync(Uri org)
    {
        try { return await ConnectCoreAsync(org); }
        catch (MsalException ex)
        {
            // Do not print token responses or credentials in authentication errors.
            throw new InvalidOperationException("Microsoft authentication failed (" + ex.ErrorCode
                + "). Check tenant/app permissions. Complete the device login and MFA when prompted.");
        }
    }

    static async Task<ServiceClient> ConnectCoreAsync(Uri org)
    {
        var clientId = Env("CICAPOS_CLIENT_ID", "51f81489-12ee-4a9e-aaae-a2591f45987d");
        var tenant = Env("CICAPOS_TENANT_ID", "organizations");
        var scopes = new[] { org.GetLeftPart(UriPartial.Authority) + "/.default" };
        var publicApp = PublicClientApplicationBuilder.Create(clientId)
            .WithAuthority("https://login.microsoftonline.com/" + tenant).Build();
        var cacheDir = Path.GetFullPath(".local/auth");
        Directory.CreateDirectory(cacheDir);
        if (!OperatingSystem.IsWindows()) File.SetUnixFileMode(cacheDir, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
        // Separate device-login caches across apps and tenants. Username selects the account below.
        var cacheKey = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(
            System.Text.Encoding.UTF8.GetBytes(clientId + "|" + tenant + "|device")));
        var cachePath = Path.Combine(cacheDir, cacheKey + ".bin");
        publicApp.UserTokenCache.SetBeforeAccess(a =>
        {
            if (File.Exists(cachePath)) a.TokenCache.DeserializeMsalV3(File.ReadAllBytes(cachePath));
        });
        publicApp.UserTokenCache.SetAfterAccess(a =>
        {
            if (!a.HasStateChanged) return;
            var temporary = cachePath + "." + Guid.NewGuid().ToString("N") + ".tmp";
            try
            {
                var options = new FileStreamOptions { Mode = FileMode.CreateNew, Access = FileAccess.Write };
                if (!OperatingSystem.IsWindows()) options.UnixCreateMode = UnixFileMode.UserRead | UnixFileMode.UserWrite;
                using (var file = new FileStream(temporary, options))
                    file.Write(a.TokenCache.SerializeMsalV3());
                File.Move(temporary, cachePath, overwrite: true);
            }
            finally
            {
                if (File.Exists(temporary)) File.Delete(temporary);
            }
        });
        var username = Env("CICAPOS_USERNAME");
        async Task<string> UserToken(string _)
        {
            var accounts = (await publicApp.GetAccountsAsync()).ToList();
            var account = username.Length > 0
                ? accounts.FirstOrDefault(a => string.Equals(a.Username, username, StringComparison.OrdinalIgnoreCase))
                : accounts.Count == 1 ? accounts[0] : null;
            if (account != null)
            {
                try { return (await publicApp.AcquireTokenSilent(scopes, account).ExecuteAsync()).AccessToken; }
                catch (MsalUiRequiredException) { }
            }
            var result = await publicApp.AcquireTokenWithDeviceCode(scopes, code =>
            {
                Console.WriteLine(code.Message);
                if (username.Length > 0) Console.WriteLine("Sign in with configured Microsoft work account: " + username);
                return Task.CompletedTask;
            }).ExecuteAsync();
            if (username.Length > 0 && !string.Equals(result.Account?.Username, username, StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("Signed-in account does not match CICAPOS_USERNAME. Use the configured work account.");
            return result.AccessToken;
        }
        await UserToken("");
        // Writes are never transparently replayed after an ambiguous SDK failure.
        return new ServiceClient(org, UserToken, true) { MaxRetryCount = 0 };
    }
}

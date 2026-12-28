using System;
using System.Drawing;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal sealed class Demo : Form {
    private const string Host = "demo.putrid-swarm.example";
    private const string Home = "https://" + Host + "/index.html";
    private readonly WebView2 web = new WebView2();
    private readonly string profile;
    private readonly string probe;
    private Rectangle restored;
    private FormWindowState previous;

    [STAThread]
    public static void Main(string[] args) {
        Guid run;
        bool qa = args.Length == 2 && (args[0] == "--start-test" || args[0] == "--resume-test") &&
            Guid.TryParseExact(args[1], "N", out run);
        string folder = qa ? Path.Combine(Path.GetTempPath(), "PutridSwarm-Test-" + args[1])
            : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "PutridSwarm", "Demo");
        bool first;
        using (var single = new Mutex(true, @"Local\PutridSwarm_Demo" + (qa ? args[1] : ""), out first)) {
            if (!first) return;
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new Demo(folder, qa ? args[0] : null));
        }
    }

    private Demo(string folder, string mode) {
        profile = folder;
        probe = mode;
        Text = "Putrid Swarm  |  Demo";
        BackColor = Color.FromArgb(20,16,11);
        StartPosition = FormStartPosition.CenterScreen;
        Rectangle area = Screen.PrimaryScreen.WorkingArea;
        int width = Math.Min(1280, Math.Min(area.Width - 48, (area.Height - 84) * 16 / 9));
        ClientSize = new Size(width, width * 9 / 16);
        MinimumSize = new Size(640, 380);
        web.Dock = DockStyle.Fill;
        web.DefaultBackgroundColor = BackColor;
        Controls.Add(web);
        if (probe != null) { ShowInTaskbar = false; Opacity = 0; }
        Shown += Start;
        web.KeyDown += delegate(object sender, KeyEventArgs e) {
            if (e.KeyCode != Keys.F11) return;
            e.Handled = true;
            if (FormBorderStyle == FormBorderStyle.None) {
                FormBorderStyle = FormBorderStyle.Sizable;
                Bounds = restored;
                WindowState = previous;
            } else {
                previous = WindowState;
                restored = previous == FormWindowState.Normal ? Bounds : RestoreBounds;
                Rectangle screen = Screen.FromControl(this).Bounds;
                WindowState = FormWindowState.Normal;
                FormBorderStyle = FormBorderStyle.None;
                Bounds = screen;
            }
        };
    }

    private async void Start(object sender, EventArgs args) {
        try {
            string game = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "game");
            if (!File.Exists(Path.Combine(game, "index.html"))) throw new FileNotFoundException("Missing game/index.html");
            Directory.CreateDirectory(profile);
            var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(profile,"Browser"));
            await web.EnsureCoreWebView2Async(env);
            var core = web.CoreWebView2;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.AreBrowserAcceleratorKeysEnabled = false;
            core.Settings.IsZoomControlEnabled = false;
            core.Settings.AreHostObjectsAllowed = false;
            core.SetVirtualHostNameToFolderMapping(Host, game, CoreWebView2HostResourceAccessKind.DenyCors);
            core.NavigationStarting += (o, e) => { if (e.Uri != Home) e.Cancel = true; };
            core.NewWindowRequested += (o, e) => { e.Handled = true; };
            core.DownloadStarting += (o, e) => { e.Cancel = true; };
            core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
            core.WebResourceRequested += (o, e) => {
                var uri = new Uri(e.Request.Uri);
                if ((uri.Scheme == "http" || uri.Scheme == "https") && (uri.Scheme != "https" || uri.Host != Host || !uri.IsDefaultPort))
                    e.Response = env.CreateWebResourceResponse(null, 403, "Offline", "");
            };
            if (probe != null) core.IsMuted = true;
            core.Navigate(Home);
            web.Focus();
            if (probe != null) await CheckSave(core);
        } catch (Exception ex) {
            if (IsDisposed) return;
            Environment.ExitCode = 1;
            if (probe != null) File.WriteAllText(Path.Combine(profile, "failure.txt"), ex.ToString());
            else MessageBox.Show("Vérifiez le dossier game et Microsoft Edge WebView2 Runtime.\nCheck the game folder and Microsoft Edge WebView2 Runtime.\n\n" + ex.Message, Text);
            Close();
        }
    }

    // Only accessible in a temporary GUID profile. Use the same buttons as the player.
    private async Task CheckSave(CoreWebView2 core) {
        string action = probe == "--start-test" ? "start" : "continue";
        string result = probe == "--start-test" ? "start" : "resume";
        string last = "";
        for (int i = 0; i < 180; i++) {
            await Task.Delay(500);
            last = await core.ExecuteScriptAsync(@"(() => {
              const find = s => document.querySelector(s);
              const save = JSON.parse(localStorage.getItem('putrid-swarm.save.v1') || 'null');
              if (find('.yard-frame') && save && save.phase === 'day' && save.day === 1) return 'seed-' + save.seed;
              const btn = find('.gate button, .notice button, .intro .skip, [data-menu-item=" + action + @"]');
              if (btn && !btn.disabled) btn.click();
              return document.body.innerText.slice(0,200);
            })()");
            if (last.StartsWith("\"seed-")) {
                await Task.Delay(1300);
                using (var file = File.Create(Path.Combine(profile,result + ".png")))
                    await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, file);
                File.WriteAllText(Path.Combine(profile,result + ".txt"), last);
                Close();
                return;
            }
        }
        throw new TimeoutException("Day 1 did not load: " + last);
    }
}

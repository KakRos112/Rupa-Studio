// Tray launcher for Rupa Studio. Build with tray\build.bat (C# 5, .NET Framework).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Management;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Rupa Studio")]
[assembly: AssemblyProduct("Rupa Studio")]
[assembly: AssemblyVersion("1.0.0.0")]

static class Program
{
    public static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    public static readonly int Port = ReadPort();
    public static readonly string Url = "http://127.0.0.1:" + Port;

    static int ReadPort()
    {
        int port;
        return int.TryParse(Environment.GetEnvironmentVariable("RUPA_PORT"), out port) ? port : 3211;
    }

    public static EventWaitHandle Signal(string name)
    {
        return new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\RupaStudio-" + Port + "-" + name);
    }

    public static void OpenBrowser()
    {
        try { Process.Start(new ProcessStartInfo(Url) { UseShellExecute = true }); }
        catch (Exception e) { MessageBox.Show("Browser gagal dibuka. Buka " + Url + "\n\n" + e.Message, "Rupa Studio"); }
    }

    [STAThread]
    static void Main(string[] args)
    {
        string option = args.Length > 0 ? args[0] : "";
        bool first;
        using (new Mutex(true, @"Local\RupaStudio-" + Port, out first))
        {
            if (option == "--restart" || option == "--quit")
            {
                // Sent to the running copy, for scripts. Does nothing without one.
                if (!first) using (EventWaitHandle signal = Signal(option)) signal.Set();
                return;
            }
            if (!first) { OpenBrowser(); return; }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new Tray(option != "--hidden"));
        }
    }
}

class Tray : ApplicationContext
{
    const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    readonly NotifyIcon icon = new NotifyIcon();
    readonly ToolStripMenuItem state = new ToolStripMenuItem { Enabled = false };
    readonly ToolStripMenuItem startup = new ToolStripMenuItem("Jalankan saat Windows menyala");
    readonly SynchronizationContext ui;
    readonly IntPtr job;
    readonly string logPath = Path.Combine(Program.Root, "server.log");
    readonly object logLock = new object();
    Process server;
    bool external, asking;

    public Tray(bool openBrowser)
    {
        ui = new WindowsFormsSynchronizationContext();
        SynchronizationContext.SetSynchronizationContext(ui);
        job = Native.CreateServerJob();

        ContextMenuStrip menu = new ContextMenuStrip();
        ToolStripItem open = menu.Items.Add("Buka Studio", null, delegate { Program.OpenBrowser(); });
        open.Font = new Font(open.Font, FontStyle.Bold);
        menu.Items.Add(state);
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("Mulai ulang server", null, delegate { Restart(); });
        menu.Items.Add("Lihat log", null, delegate { ShowLog(); });
        startup.Click += delegate { ToggleStartup(); };
        menu.Items.Add(startup);
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("Keluar", null, delegate { Quit(); });
        menu.Opening += delegate { startup.Checked = StartupValue() == StartupCommand(); };

        icon.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        icon.ContextMenuStrip = menu;
        icon.DoubleClick += delegate { Program.OpenBrowser(); };
        icon.Visible = true;

        Listen("--restart", Restart);
        Listen("--quit", Quit);
        Start(openBrowser);
    }

    void Listen(string name, Action action)
    {
        ThreadPool.RegisterWaitForSingleObject(Program.Signal(name),
            delegate { ui.Post(delegate { action(); }, null); }, null, Timeout.Infinite, false);
    }

    void SetState(string text)
    {
        state.Text = text;
        icon.Text = "Rupa Studio · " + text;
    }

    void Notify(string text, ToolTipIcon kind)
    {
        icon.ShowBalloonTip(5000, "Rupa Studio", text, kind);
    }

    static bool Listening()
    {
        try
        {
            using (TcpClient client = new TcpClient())
            {
                IAsyncResult wait = client.BeginConnect(IPAddress.Loopback, Program.Port, null, null);
                if (!wait.AsyncWaitHandle.WaitOne(500)) return false;
                client.EndConnect(wait);
                return true;
            }
        }
        catch (SocketException) { return false; }
    }

    static string Get(string route)
    {
        try
        {
            HttpWebRequest request = (HttpWebRequest)WebRequest.Create(Program.Url + route);
            request.Proxy = null;
            request.Timeout = 3000;
            using (WebResponse response = request.GetResponse())
            using (StreamReader reader = new StreamReader(response.GetResponseStream(), Encoding.UTF8))
                return reader.ReadToEnd();
        }
        catch (WebException) { return ""; }
    }

    static bool Working()
    {
        return Regex.IsMatch(Get("/api/status"), "\"active\":\"[a-f0-9-]{36}\"") ||
            Get("/api/shopee/products/caption-batch").Contains("\"running\":true") ||
            Get("/api/poses/status").Contains("\"busy\":true");
    }

    void Start(bool openBrowser)
    {
        external = false;
        if (Listening())
        {
            external = true;
            SetState("Server dari jendela lain");
            if (openBrowser) Program.OpenBrowser();
            else Notify("Server sudah berjalan dari jendela lain.", ToolTipIcon.Info);
            return;
        }
        if (!Directory.Exists(Path.Combine(Program.Root, @"node_modules\sharp")))
        {
            SetState("Server mati");
            MessageBox.Show("Jalankan Jalankan.bat sekali untuk memasang dependensi, lalu buka Rupa Studio lagi.", "Rupa Studio");
            return;
        }
        SetState("Menyalakan server");
        ProcessStartInfo info = new ProcessStartInfo("node.exe", "server.js")
        {
            WorkingDirectory = Program.Root,
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8,
            StandardErrorEncoding = Encoding.UTF8
        };
        FileInfo old = new FileInfo(logPath);
        if (old.Exists && old.Length > 1000000) try { old.Delete(); } catch (IOException) { }
        Log("Server dinyalakan");
        Process process = new Process { StartInfo = info, EnableRaisingEvents = true };
        process.OutputDataReceived += delegate(object s, DataReceivedEventArgs e) { if (e.Data != null) Log(e.Data); };
        process.ErrorDataReceived += delegate(object s, DataReceivedEventArgs e) { if (e.Data != null) Log(e.Data); };
        process.Exited += delegate { ui.Post(delegate { Exited(process); }, null); };
        server = process;
        try { process.Start(); }
        catch (System.ComponentModel.Win32Exception e)
        {
            server = null;
            SetState("Server mati");
            MessageBox.Show("Node.js tidak dapat dijalankan. Pasang Node.js 24 atau lebih baru.\n\n" + e.Message, "Rupa Studio");
            return;
        }
        Native.AssignProcessToJobObject(job, process.Handle);
        process.BeginOutputReadLine();
        process.BeginErrorReadLine();
        ThreadPool.QueueUserWorkItem(delegate { WaitReady(process, openBrowser); });
    }

    void WaitReady(Process process, bool openBrowser)
    {
        for (int i = 0; i < 150; i++)
        {
            if (process.HasExited) return;
            if (Listening())
            {
                ui.Post(delegate
                {
                    if (server != process) return;
                    SetState("Server berjalan");
                    if (openBrowser) Program.OpenBrowser();
                }, null);
                return;
            }
            Thread.Sleep(200);
        }
        ui.Post(delegate
        {
            if (server == process) Notify("Server belum siap. Pilih Lihat log untuk memeriksa.", ToolTipIcon.Warning);
        }, null);
    }

    void Exited(Process process)
    {
        if (server != process) return; // stopped on purpose
        server = null;
        Log("Server berhenti sendiri");
        SetState("Server mati");
        Notify("Server berhenti. Klik kanan ikon lalu pilih Mulai ulang server.", ToolTipIcon.Error);
    }

    void Stop()
    {
        Process process = server;
        server = null;
        if (process == null) return;
        // Only the Codex processes that this server started, never other ones.
        List<Process> codex = new List<Process>();
        try
        {
            string query = "SELECT ProcessId FROM Win32_Process WHERE Name='codex.exe' AND ParentProcessId=" + process.Id;
            using (ManagementObjectSearcher search = new ManagementObjectSearcher(query))
                foreach (ManagementBaseObject row in search.Get())
                    try { codex.Add(Process.GetProcessById(Convert.ToInt32(row["ProcessId"]))); }
                    catch (ArgumentException) { }
        }
        catch (ManagementException) { }
        codex.Insert(0, process);
        foreach (Process item in codex)
        {
            try { item.Kill(); item.WaitForExit(5000); }
            catch (InvalidOperationException) { }
            catch (System.ComponentModel.Win32Exception) { }
        }
        Log("Server dimatikan");
    }

    bool MayStop(string action)
    {
        if (server == null || !Working()) return true;
        return MessageBox.Show("Masih ada pekerjaan yang berjalan. " + action + " akan menghentikannya. Lanjutkan?",
            "Rupa Studio", MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) == DialogResult.Yes;
    }

    void Guard(Action action)
    {
        if (asking) return;
        asking = true;
        try { action(); }
        finally { asking = false; }
    }

    void Restart()
    {
        Guard(delegate
        {
            if (external && Listening())
            {
                MessageBox.Show("Server berjalan dari jendela Jalankan.bat. Tutup jendela itu dulu, lalu pilih Mulai ulang server.", "Rupa Studio");
                return;
            }
            if (!MayStop("Mulai ulang")) return;
            Stop();
            Start(false);
        });
    }

    void Quit()
    {
        Guard(delegate
        {
            if (!MayStop("Keluar")) return;
            Stop();
            icon.Visible = false;
            icon.Dispose();
            ExitThread();
        });
    }

    void ShowLog()
    {
        if (!File.Exists(logPath)) Log("Log dibuat");
        try { Process.Start("notepad.exe", "\"" + logPath + "\""); }
        catch (System.ComponentModel.Win32Exception e) { MessageBox.Show(e.Message, "Rupa Studio"); }
    }

    void Log(string line)
    {
        lock (logLock)
            try { File.AppendAllText(logPath, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss  ") + line + Environment.NewLine, Encoding.UTF8); }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
    }

    static string StartupCommand() { return "\"" + Application.ExecutablePath + "\" --hidden"; }

    static string StartupValue()
    {
        using (RegistryKey key = Registry.CurrentUser.OpenSubKey(RunKey))
            return key == null ? null : key.GetValue("RupaStudio") as string;
    }

    static void ToggleStartup()
    {
        bool enabled = StartupValue() == StartupCommand();
        using (RegistryKey key = Registry.CurrentUser.CreateSubKey(RunKey))
        {
            if (enabled) key.DeleteValue("RupaStudio", false);
            else key.SetValue("RupaStudio", StartupCommand());
        }
    }
}

static class Native
{
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    static extern IntPtr CreateJobObject(IntPtr attributes, string name);
    [DllImport("kernel32.dll")]
    public static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    [DllImport("kernel32.dll")]
    static extern bool SetInformationJobObject(IntPtr job, int type, ref ExtendedLimits info, int length);

    [StructLayout(LayoutKind.Sequential)]
    struct ExtendedLimits
    {
        public long ProcessTime, JobTime;
        public uint Flags;
        public UIntPtr MinWorkingSet, MaxWorkingSet;
        public uint ActiveProcesses;
        public UIntPtr Affinity;
        public uint Priority, Scheduling;
        public ulong Read, Write, Other, ReadBytes, WriteBytes, OtherBytes;
        public UIntPtr ProcessMemory, JobMemory, PeakProcess, PeakJob;
    }

    // The server ends with this program even after a crash. Its children stay
    // outside the job, so image viewers opened from Studio are left alone.
    public static IntPtr CreateServerJob()
    {
        IntPtr job = CreateJobObject(IntPtr.Zero, null);
        ExtendedLimits limits = new ExtendedLimits();
        limits.Flags = 0x2000 | 0x1000; // KILL_ON_JOB_CLOSE | SILENT_BREAKAWAY_OK
        SetInformationJobObject(job, 9, ref limits, Marshal.SizeOf(typeof(ExtendedLimits)));
        return job;
    }
}

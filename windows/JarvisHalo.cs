using System;
using System.IO;
using System.Drawing;
using System.Diagnostics;
using System.Threading;
using System.Threading.Tasks;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("JarvisHalo")]
[assembly: AssemblyProduct("JarvisHalo")]
[assembly: AssemblyDescription("JarvisHalo")]
[assembly: AssemblyVersion("0.7.0.0")]

static class Desktop {
    public const string Title = "JarvisHalo";
    public static string Data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "JarvisHalo", "Desktop");
    public static EventWaitHandle Wake;
    public static byte[] Resource(string name) {
        using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
        using (MemoryStream m = new MemoryStream()) { s.CopyTo(m); return m.ToArray(); }
    }
    static Assembly Resolve(object _, ResolveEventArgs args) {
        string name = new AssemblyName(args.Name).Name;
        if (name != "Microsoft.Web.WebView2.Core" && name != "Microsoft.Web.WebView2.WinForms") return null;
        return Assembly.Load(Resource(name+".dll"));
    }
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr context);
    [STAThread]
    static void Main() {
        bool first;
        using (Wake = new EventWaitHandle(false,EventResetMode.AutoReset,@"Local\JarvisHaloDesktop_05",out first)) {
            if (!first) { Wake.Set(); return; }
            try {
                AppDomain.CurrentDomain.AssemblyResolve += Resolve;
                SetProcessDpiAwarenessContext(new IntPtr(-4));
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                #if CHECK
                Data = Path.Combine(Environment.CurrentDirectory,"TestData");
#endif
                Directory.CreateDirectory(Data);
                Run();
            } catch (Exception e) { Fail(e); }
        }
    }
    public static void Fail(Exception e) {
#if CHECK
        File.AppendAllText("check.log",e.ToString()+"\n");
#else
        MessageBox.Show(e.GetBaseException().Message,Title, MessageBoxButtons.OK, MessageBoxIcon.Warning);
#endif
    }
    static void Run() {
        string folder = Path.Combine(Data, "WebView2-1.0.4402.50");
        Directory.CreateDirectory(folder);
        string dll = Path.Combine(folder, "WebView2Loader.dll");
        byte[] bytes = Resource("WebView2Loader.dll");
        if(!File.Exists(dll) || !System.Linq.Enumerable.SequenceEqual(File.ReadAllBytes(dll), bytes)) File.WriteAllBytes(dll,bytes);
        CoreWebView2Environment.SetLoaderDllFolderPath(folder);
        using (Halo form = new Halo()) Application.Run(form);
    }
}

sealed class Halo : Form {
    const string Entry = "http://127.0.0.1:18475/star05/index.html";
    const string Root = @"__PROJECT__";
    const string Voice = @"__VOICE__";
    readonly WebView2 web = new WebView2();
    readonly Label loading = new Label();
    Process host;
    RegisteredWaitHandle wait;
    bool closing;
    FormWindowState beforeFull;
    Rectangle oldBounds;
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h,int attr,ref int val,int len);
    public Halo() {
        Text = Desktop.Title;
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = web.DefaultBackgroundColor = Color.FromArgb(12,13,16);
        StartPosition = FormStartPosition.CenterScreen;
        Size = new Size(1250,810);
        MinimumSize = new Size(650,450);
        WindowState = FormWindowState.Maximized;
        loading.Text = "JarvisHalo";
        loading.Font = new Font("Microsoft YaHei UI",14,FontStyle.Regular);
        loading.ForeColor = Color.FromArgb(206,244,248);
        loading.TextAlign = ContentAlignment.MiddleCenter;
        loading.Dock = web.Dock = DockStyle.Fill;
        Controls.Add(loading);
        Controls.Add(web);
        loading.BringToFront();
    }

    async void Drain(StreamReader stream) {
        try { while(await stream.ReadLineAsync()!=null) {} } catch(IOException){} catch(ObjectDisposedException){}
    }
    async Task StartService() {
        string python = Path.Combine(Voice,@".venv\Scripts\python.exe");
        if(!File.Exists(python) || !File.Exists(Path.Combine(Root,@"windows\host.py")))
            throw new IOException("找不到 JarvisHalo 程序或语音环境。请确认原目录仍在：\n"+Root+"\n"+Voice);
        var start = new ProcessStartInfo(python,@"-I -B -u windows\host.py") {
            WorkingDirectory=Root, UseShellExecute=false, CreateNoWindow=true,
            RedirectStandardInput=true, RedirectStandardOutput=true, RedirectStandardError=true
        };
        start.EnvironmentVariables["JARVIS_ZIPVOICE_DIR"]=Voice;
        host = Process.Start(start);
        host.BeginErrorReadLine();
        var ready=host.StandardOutput.ReadLineAsync();
        if(await Task.WhenAny(ready,Task.Delay(20000))!=ready) throw new IOException("JarvisHalo 启动超时，请关闭后重试。");
        string reply=await ready;
        if(reply=="busy") throw new IOException("JarvisHalo 桌面端口 18475 已被占用。请稍后重试。");
        if(reply=="voice") throw new IOException("没有找到离线音色，请先导入声音。");
        if(reply!=Entry) throw new IOException("JarvisHalo 服务未能正常启动，请检查程序目录。");
        Drain(host.StandardOutput);
    }

    protected override async void OnShown(EventArgs args) {
        base.OnShown(args);
        try {
            int dark=1;
            DwmSetWindowAttribute(Handle,20,ref dark,4);
            wait=ThreadPool.RegisterWaitForSingleObject(Desktop.Wake,delegate {
                if(!closing && IsHandleCreated) {
                    try { BeginInvoke((Action)delegate {
                        if(WindowState==FormWindowState.Minimized) WindowState=FormWindowState.Normal;
                        Activate(); BringToFront();
                    }); } catch(InvalidOperationException){}
                }
            },null,Timeout.Infinite,false);
            await StartService();
            if(closing) return;
            host.Exited+=delegate {
                if(!closing && IsHandleCreated) {
                    try { BeginInvoke((Action)delegate{if(!closing) Error(new IOException("本机服务已退出，请重新打开 JarvisHalo。"));}); }
                    catch(InvalidOperationException){}
                }
            };
            host.EnableRaisingEvents=true;
            var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(Desktop.Data,"Profile"));
            if(closing)return;
            await web.EnsureCoreWebView2Async(env);
            if(closing)return;
            var core=web.CoreWebView2;
            core.Settings.IsStatusBarEnabled=false;
            core.Settings.IsSwipeNavigationEnabled=false;
            core.Settings.AreBrowserAcceleratorKeysEnabled=false;
            core.Settings.AreDevToolsEnabled=false;
            core.Settings.AreDefaultContextMenusEnabled=false;
            core.NavigationStarting+=(s,e)=>{ if(e.Uri!=Entry) e.Cancel=true; };
            core.NewWindowRequested+=(s,e)=>{
                e.Handled=true;
                Uri link;
                if(e.IsUserInitiated && Uri.TryCreate(e.Uri,UriKind.Absolute,out link)
                    && (link.Scheme=="https" || link.Scheme=="http")) {
                    try { Process.Start(new ProcessStartInfo(link.AbsoluteUri){UseShellExecute=true}); }
                    catch { MessageBox.Show(this,"无法打开外部链接。",Text); }
                }
            };
            core.ContainsFullScreenElementChanged+=delegate {
                if(core.ContainsFullScreenElement) {
                    beforeFull=WindowState; oldBounds=RestoreBounds;
                    var screen=Screen.FromControl(this);
                    WindowState=FormWindowState.Normal;
                    FormBorderStyle=FormBorderStyle.None;
                    Bounds=screen.Bounds;
                } else {
                    FormBorderStyle=FormBorderStyle.Sizable;
                    Bounds=oldBounds; WindowState=beforeFull;
                }
            };

            await core.AddScriptToExecuteOnDocumentCreatedAsync(
                "if(location.href==='"+Entry+"' && localStorage.getItem('jarvis-prefs')===null)"+
                "localStorage.setItem('jarvis-prefs',JSON.stringify({assistant:'Jarvis',rate:0.8,sound:false,"+
                "narrator:{source:'service',id:'Jarvis',allow:true,endpoint:'zipvoice-local-v1'}}));");
            core.NavigationCompleted+=async (s,e)=>{
                if(closing)return;
                if(!e.IsSuccess) {
                    if(e.WebErrorStatus!=CoreWebView2WebErrorStatus.OperationCanceled)
                        Error(new IOException("未能打开 JarvisHalo，请关闭后重试。"));
                    return;
                }
                try {
                    string ok=await core.ExecuteScriptAsync("!!(window.bridge && window.Voice && document.querySelector('#composer'))");
                    if(ok!="true") throw new IOException("JarvisHalo 界面加载失败，请检查界面文件。");
                    loading.Hide(); web.Focus();
#if CHECK
                    await Check(core);
#endif
                }catch(Exception ex){Error(ex);}
            };
            core.Navigate(Entry);
        }catch(Exception ex){Error(ex);}
    }
    void Error(Exception ex) {
        if(closing)return;
        Desktop.Fail(ex);
        Close();
    }
    protected override void OnFormClosing(FormClosingEventArgs e) {
        closing=true;
        if(wait!=null)wait.Unregister(null);
        web.Dispose();
        if(host!=null) {
            try { host.StandardInput.Close(); host.WaitForExit(1500); }
            catch(IOException){} catch(InvalidOperationException){}
            host.Dispose();
        }
        base.OnFormClosing(e);
    }
#if CHECK
    async Task Check(CoreWebView2 core) {
        core.IsMuted=true;
        string init=await core.ExecuteScriptAsync(@"(()=>{
            document.getElementById('voiceInfo').click();
            window.lastPlay=false;
            const play=HTMLMediaElement.prototype.play;
            HTMLMediaElement.prototype.play=function(){
                this.addEventListener('playing',()=>{window.lastPlay=this.duration},{once:true});
                return play.call(this);
            };
            const last=localStorage.getItem('desktop-relaunch');
            localStorage.setItem('desktop-relaunch','yes');
            return [last,prefs.narrator.id,prefs.rate,Stage.name()];
        })()");
        File.AppendAllText("check.log",init+"\n");
        for(int i=0;i<60;i++){
            await Task.Delay(200);
            if(await core.ExecuteScriptAsync("document.querySelector('#narrator-voice')?.value==='Jarvis'")== "true") break;
        }
        string played=await core.ExecuteScriptAsync("document.querySelector('[data-voice-action=sample]').click(); Voice.state");
        for(int i=0;i<120;i++){
            await Task.Delay(250);
            string audio=await core.ExecuteScriptAsync("window.lastPlay");
            if(audio!="false"){
                File.AppendAllText("check.log",played+" audio duration="+audio+"\n");
                Close();return;
            }
        }
        throw new Exception("No audio playback");
    }
#endif
}

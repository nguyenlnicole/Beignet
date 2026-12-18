using System;
using System.IO;
using System.IO.Compression;
using System.Diagnostics;
using System.Reflection;
using System.Windows.Forms;
class Beignet {
 [STAThread] static void Main(string[] args){
 string dir=Path.Combine(Path.GetTempPath(),"BeignetRCD-"+Guid.NewGuid().ToString("N"));
 try {
 Directory.CreateDirectory(dir);
 using(var input=Assembly.GetExecutingAssembly().GetManifestResourceStream("payload"))
 using(var zip=new ZipArchive(input,ZipArchiveMode.Read)){zip.ExtractToDirectory(dir);}
 string root=Directory.GetDirectories(dir)[0];
 string exe=Path.Combine(root,"BeignetRCD.exe");
 if(!File.Exists(exe)||!File.Exists(Path.Combine(root,@"resources\app\app\main.js")))throw new Exception("Missing application files.");
 if(args.Length==1 && args[0]=="--check-package"){Environment.ExitCode=0;return;}
 var p=Process.Start(new ProcessStartInfo(exe){WorkingDirectory=root,UseShellExecute=false});
 p.WaitForExit();
 if(p.ExitCode!=0)throw new Exception("Windows returned "+p.ExitCode);
 }catch(Exception e){Environment.ExitCode=1;if(args.Length==0)MessageBox.Show(e.Message,"BeignetRCD");}
 finally{try{Directory.Delete(dir,true);}catch{}}
 }}

"""Tries set-up-copies.cmd on Windows, with a made-up ssh that doesn't let this PC in at first.

    python windows/try_copies.py

Only for a throwaway Windows computer: it really adds the key, the folder and the scheduled task.
Run by .github/workflows/windows-app.yml.
"""
import glob
import json
import os
import subprocess
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
SSH = """
using System; using System.IO; using System.Security.Cryptography; using System.Text;
class Ssh { static int Main(string[] args) {
  string place = AppDomain.CurrentDomain.BaseDirectory, said = args[args.Length - 1], at = args[args.Length - 2];
  File.AppendAllText(place + "asked.txt", at + ": " + said + "\\n");
  if (at.EndsWith("@far")) { Console.Error.WriteLine("ssh: connect to host far port 22: Connection timed out"); return 255; }
  if (!File.Exists(place + "once")) { File.WriteAllText(place + "once", ""); Console.Error.WriteLine("minecraft@near: Permission denied (publickey)."); return 255; }
  if (!File.Exists(place + "twice")) { File.WriteAllText(place + "twice", ""); Console.Error.WriteLine("minecraft@near: Permission denied (publickey)."); return 255; }
  byte[] backup = Encoding.ASCII.GetBytes("a whole world" + (said.EndsWith("zomboid") ? " with zombies" : ""));
  if (said == "games") Console.Write("minecraft\\nzomboid\\n");
  else if (said.StartsWith("newest")) Console.WriteLine("server-2026-12-24-06-00.tar.gz " + backup.Length + " " + BitConverter.ToString(SHA256.Create().ComputeHash(backup)).Replace("-", "").ToLower());
  else if (said.StartsWith("get ")) { var to = Console.OpenStandardOutput(); to.Write(backup, 0, backup.Length); }
  return 0; } }
"""


def main():
    with open(f"{HERE}/set-up-copies.cmd") as f, open(f"{HERE}/copy-backups.ps1") as g:  # the way panel.py makes it
        script = f.read().replace("@COPIER@", g.read().strip()).replace("@SERVER@", "far").replace("@USER@", "minecraft")
    with tempfile.TemporaryDirectory() as d:
        folder = os.path.join(d, "it's a folder")
        os.mkdir(folder)
        with open(f"{d}/ssh.cs", "w") as f:
            f.write(SSH)
        subprocess.run(["powershell", "-NoProfile", "-Command", f"Add-Type -Path '{d}/ssh.cs' -OutputAssembly '{d}/ssh.exe' -OutputType ConsoleApplication"], check=True)
        with open(f"{folder}/set-up-copies.cmd", "w", newline="\r\n") as f:
            f.write(script)

        def run(keys):
            ran = subprocess.run(["cmd", "/c", os.path.join(folder, "set-up-copies.cmd")], input=keys, capture_output=True, text=True, timeout=300, env={**os.environ, "PATH": d + os.pathsep + os.environ["PATH"]})
            print(ran.stdout, ran.stderr)
            return ran.stdout
        said = run("near\n" + "\n" * 5)
        assert "At line" not in said, "ssh's own words are enough"
        for words in ("This PC can't reach it", "Found it.", "hasn't let this PC in yet", "ssh-ed25519 ", "This PC can download the backups.", "All set."):
            assert words in said, words
        copies = os.path.join(os.environ["USERPROFILE"], "classypanel-backups")
        for part, text in (("daily", "a whole world"), ("zomboid/daily", "a whole world with zombies")):
            with open(f"{copies}/{part}/server-2026-12-24-06-00.tar.gz") as f:
                assert f.read() == text
        settings, = glob.glob(os.path.join(os.environ["LOCALAPPDATA"], "classypanel-copies", "settings.json"))
        with open(settings, encoding="utf-8-sig") as f:
            assert json.load(f)["server"] == "near"
        subprocess.run(["schtasks", "/query", "/tn", "classypanel backup copy"], check=True)
        said = run("\n" * 5)  # again, for a PC that's let in already
        assert "All set." in said and "ssh-ed25519" not in said
        print("the copies work")


main()

$WshShell = New-Object -ComObject WScript.Shell
$StartupFolder = [System.Environment]::GetFolderPath('Startup')
$ShortcutPath = Join-Path $StartupFolder "iRacingStrategyBridge.lnk"
$ScriptFolder = Get-Location

$Shortcut = $WshShell.CreateShortcut($ShortcutPath)
$Shortcut.TargetPath = "cmd.exe"
$Shortcut.Arguments = "/c start /min Start-Mission.bat"
$Shortcut.WorkingDirectory = $ScriptFolder.Path
$Shortcut.IconLocation = "cmd.exe,0"
$Shortcut.Save()

Write-Host "✅ Mission Control Auto-Start installed!" -ForegroundColor Cyan
Write-Host "The bridge will now start minimized in the background whenever you turn on your PC."

@echo off
cd /d "%~dp0"
powershell.exe -NoProfile -Command "try { $key=(Get-Content -Raw .\Beignet-access.txt).Trim(); $list=Invoke-RestMethod -Method Post -Uri 'https://beignetrcd-signal.onrender.com/relay' -Headers @{Authorization=('Bearer '+$key)} -MaximumRedirection 0 -TimeoutSec 90 -ErrorAction Stop; if(!($list | Where-Object {$_.credential -and $_.username})){throw 'Missing settings'}; Set-Clipboard -Value (ConvertTo-Json -InputObject @($list) -Depth 6 -Compress); Write-Host 'Temporary settings copied. Paste into Connection settings > STUN / TURN servers on your controller. Keep private.' } catch {Write-Host 'Could not get relay settings. Check the Render deployment and Cloudflare credentials.';exit 1}"
pause


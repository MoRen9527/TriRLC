' trilc-wake-tunnel-keeper launcher (D-29 no-window form, 2026-11-20 SDE; TN1 2026-12-12 restored original form)
' wscript host: Run windowstyle 0 = hidden, third arg False = no wait
' TN1 note: task rebuilt with minute/5 + onlogon dual triggers + keeper.ps1 idempotent guard (CTO 裁正形)
CreateObject("WScript.Shell").Run "powershell -NoProfile -ExecutionPolicy Bypass -File ""C:\Users\jedih\AppData\Local\trilc-wake-tunnel\keeper.ps1""", 0, False

# Watches Windows notifications (the toasts in the corner) and prints each new one as a JSON line:
#   NOTE {"id":..,"app":"WhatsApp","title":"Janu","body":"Are you coming home?"}
# Reading only: nothing is dismissed, clicked or sent. Notifications already there when it starts are skipped.
# Windows asks once (Settings > Privacy & security > Notifications); if it says no, prints "ERROR access <status>".
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $null = [Windows.UI.Notifications.Management.UserNotificationListener, Windows.UI.Notifications, ContentType = WindowsRuntime]
  $null = [Windows.UI.Notifications.UserNotification, Windows.UI.Notifications, ContentType = WindowsRuntime]
  $null = [Windows.UI.Notifications.KnownNotificationBindings, Windows.UI.Notifications, ContentType = WindowsRuntime]
  $asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
      $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
  function Await($op, [Type]$type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); $null = $t.Wait(-1); $t.Result }

  $listener = [Windows.UI.Notifications.Management.UserNotificationListener]::Current
  $access = Await ($listener.RequestAccessAsync()) ([Windows.UI.Notifications.Management.UserNotificationListenerAccessStatus])
  if ("$access" -ne 'Allowed') { Write-Output "ERROR access $access"; exit 2 }
  $listType = [System.Collections.Generic.IReadOnlyList[Windows.UI.Notifications.UserNotification]]
  $kind = [Windows.UI.Notifications.NotificationKinds]::Toast
  $seen = @{}
  foreach ($n in (Await ($listener.GetNotificationsAsync($kind)) $listType)) { $seen[$n.Id] = 1 }
  Write-Output 'READY'
  while ($true) {
    Start-Sleep -Seconds 3
    foreach ($n in (Await ($listener.GetNotificationsAsync($kind)) $listType)) {
      if ($seen.ContainsKey($n.Id)) { continue }
      $seen[$n.Id] = 1
      try {
        $app = $n.AppInfo.DisplayInfo.DisplayName
        $binding = $n.Notification.Visual.GetBinding([Windows.UI.Notifications.KnownNotificationBindings]::ToastGeneric)
        $texts = @()
        if ($binding) { $texts = @($binding.GetTextElements() | ForEach-Object { $_.Text }) }
        $o = [ordered]@{ id = $n.Id; app = "$app"; title = "$($texts | Select-Object -First 1)"; body = (($texts | Select-Object -Skip 1) -join "`n") }
        Write-Output ('NOTE ' + ($o | ConvertTo-Json -Compress))
      } catch { }
    }
  }
} catch {
  Write-Output "ERROR $($_.Exception.Message)"
  exit 1
}

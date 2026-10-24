$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$projectRoot = Split-Path -Parent $PSScriptRoot
$manifestPath = Join-Path $projectRoot 'shared/narration.json'
$clips = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
$outputDirectory = Join-Path $projectRoot 'client/public/assets/narration'
New-Item -ItemType Directory -Path $outputDirectory -Force | Out-Null
$narrator = New-Object System.Speech.Synthesis.SpeechSynthesizer
$narrator.SelectVoice('Microsoft Zira Desktop')
$narrator.Rate = -1
$format = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(22050, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
try {
 foreach ($clip in $clips.PSObject.Properties) {
  $audioPath = Join-Path $outputDirectory ($clip.Name + '.wav')
  $narrator.SetOutputToWaveFile($audioPath, $format)
  $narrator.Speak($clip.Value.text)
  $narrator.SetOutputToNull()
  $bytes = [System.IO.File]::ReadAllBytes($audioPath)
  $offset = 12
  $dataLength = 0
  while ($offset + 8 -le $bytes.Length) {
   $chunkName = [System.Text.Encoding]::ASCII.GetString($bytes, $offset, 4)
   $chunkLength = [BitConverter]::ToUInt32($bytes, $offset + 4)
   if ($chunkName -eq 'data') { $dataLength = $chunkLength; break }
   $offset += 8 + $chunkLength + ($chunkLength % 2)
  }
  if ($dataLength -lt 22050) { throw "No playable narration for $($clip.Name)" }
  $clip.Value.seconds = [Math]::Round($dataLength / 44100 + 1.2, 2)
  Write-Output "$($clip.Name): $($clip.Value.seconds)s"
 }
 [System.IO.File]::WriteAllText($manifestPath, ($clips | ConvertTo-Json -Depth 5), (New-Object System.Text.UTF8Encoding($false)))
} finally { $narrator.Dispose() }

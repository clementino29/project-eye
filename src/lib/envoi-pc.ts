// Fichiers à télécharger depuis la page Compte pour envoyer ses clips depuis le PC.
// Ils sont fabriqués dans le navigateur, juste après la création du jeton : le hub
// ne garde pas le jeton en clair et ne peut donc pas les refaire plus tard.

const adresseEnvoi = (origine: string) => `${origine.replace(/\/+$/, '')}/clips/envoi`;

/** Configuration ShareX (« custom uploader », fichier .sxcu) : captures et vidéos. */
export function configShareX(origine: string, jeton: string) {
	return JSON.stringify(
		{
			Version: '15.0.0',
			Name: 'Nohriancons (clips)',
			DestinationType: 'ImageUploader, FileUploader',
			RequestMethod: 'POST',
			RequestURL: adresseEnvoi(origine),
			Parameters: { nomFichier: '{filename}' },
			Headers: { Authorization: `Bearer ${jeton}` },
			Body: 'Binary',
			URL: '{json:url}',
			ErrorMessage: '{json:message}'
		},
		null,
		2
	);
}

/** Commande curl pour un envoi à la main (Linux, macOS, Windows 10 et plus). */
export const commandeCurl = (origine: string, jeton: string) =>
	`curl -X POST -H "Authorization: Bearer ${jeton}" -T mon-clip.mp4 "${adresseEnvoi(origine)}?nomFichier=mon-clip.mp4"`;

/** Échappe une valeur pour une chaîne PowerShell entre apostrophes. */
const ps = (v: string) => `'${v.replace(/'/g, "''")}'`;

/**
 * Script PowerShell qui surveille un dossier (Vidéos par défaut, sous-dossiers compris)
 * et envoie chaque nouveau clip ou capture au hub. Le nom du sous-dossier sert de jeu
 * (GeForce Experience, Radeon et Xbox Game Bar rangent les clips par jeu).
 * Encodé avec BOM pour que Windows PowerShell 5 lise bien les accents.
 */
export function scriptPowerShell(origine: string, jeton: string) {
	return `\uFEFF<#
  Nohriancons : envoi automatique des clips et captures vers le hub.

  Lancer : clic droit sur ce fichier > « Exécuter avec PowerShell ».
  Au démarrage de Windows : lancer une fois avec -Installer (le retirer : -Desinstaller).
  Autre dossier : -Dossier "D:\\Clips".
  Discord : par défaut, le réglage de la page Compte. -SansDiscord : seulement l'annonce.
  Seuls les fichiers apparus après le premier lancement sont envoyés.
#>
param(
  [string]$Dossier = [Environment]::GetFolderPath('MyVideos'),
  [switch]$SansDiscord,
  [switch]$Installer,
  [switch]$Desinstaller
)

$Hub = ${ps(adresseEnvoi(origine))}
$Jeton = ${ps(jeton)}
$Extensions = '.mp4', '.mov', '.mkv', '.webm', '.avi', '.png', '.jpg', '.jpeg', '.webp', '.gif'
$Etat = Join-Path $env:APPDATA 'Nohriancons'
$Journal = Join-Path $Etat 'envoyes.txt'

if ($Installer -or $Desinstaller) {
  $Raccourci = Join-Path ([Environment]::GetFolderPath('Startup')) 'Nohriancons clips.lnk'
}
if ($Desinstaller) {
  Remove-Item $Raccourci -ErrorAction SilentlyContinue
  Write-Host 'Lancement au démarrage retiré.'
  return
}
if ($Installer) {
  $s = (New-Object -ComObject WScript.Shell).CreateShortcut($Raccourci)
  $s.TargetPath = (Get-Command powershell.exe).Source
  $extra = ''
  if ($SansDiscord) { $extra = ' -SansDiscord' }
  $s.Arguments = '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + $PSCommandPath + '" -Dossier "' + $Dossier + '"' + $extra
  $s.Save()
  Write-Host 'Le script se lancera à chaque démarrage de Windows.'
  return
}

if (-not (Test-Path $Dossier)) { throw "Dossier introuvable : $Dossier" }
$Dossier = (Resolve-Path $Dossier).Path.TrimEnd('\\')
New-Item -ItemType Directory -Force -Path $Etat | Out-Null
if (-not (Test-Path $Journal)) {
  # Premier lancement : ce qui existe déjà est considéré comme envoyé.
  Get-ChildItem $Dossier -Recurse -File | Where-Object { $Extensions -contains $_.Extension.ToLower() } |
    ForEach-Object { $_.FullName } | Set-Content $Journal -Encoding UTF8
}
$Envoyes = New-Object 'System.Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
Get-Content $Journal -Encoding UTF8 | ForEach-Object { [void]$Envoyes.Add($_) }
$Tailles = @{}
$Discord = ''
if ($SansDiscord) { $Discord = '&discord=0' }

Write-Host "Surveillance de $Dossier (Ctrl+C pour arrêter)"
while ($true) {
  Get-ChildItem $Dossier -Recurse -File -ErrorAction SilentlyContinue |
    Where-Object { $Extensions -contains $_.Extension.ToLower() -and -not $Envoyes.Contains($_.FullName) } |
    ForEach-Object {
      $f = $_
      # Fichier en cours d'écriture : on attend que sa taille ne bouge plus.
      if ($Tailles[$f.FullName] -ne $f.Length) { $Tailles[$f.FullName] = $f.Length; return }
      try { $flux = [IO.File]::Open($f.FullName, 'Open', 'Read', 'None'); $flux.Close() } catch { return }

      $jeu = ''
      if ($f.DirectoryName -ne $Dossier) { $jeu = Split-Path $f.DirectoryName -Leaf }
      $url = $Hub + '?nomFichier=' + [uri]::EscapeDataString($f.Name) + '&jeu=' + [uri]::EscapeDataString($jeu) + $Discord
      Write-Host "Envoi de $($f.Name)..."
      $sortie = & curl.exe -sS -X POST -H "Authorization: Bearer $Jeton" -H 'Content-Type: application/octet-stream' -T $f.FullName -w "\`n%{http_code}" $url
      $code = ($sortie | Select-Object -Last 1)
      if ($code -eq '200') {
        Write-Host '  envoyé'
        [void]$Envoyes.Add($f.FullName)
        Add-Content $Journal $f.FullName -Encoding UTF8
      } elseif ($code -eq '401' -or $code -eq '403') {
        Write-Host '  refusé : jeton invalide ou droits retirés. Recrée un jeton sur la page Compte.'
        exit 1
      } elseif ($code -eq '413' -or $code -eq '415') {
        Write-Host "  ignoré : $(($sortie | Select-Object -SkipLast 1) -join ' ')"
        [void]$Envoyes.Add($f.FullName)
        Add-Content $Journal $f.FullName -Encoding UTF8
      } else {
        Write-Host "  échec ($code), nouvel essai plus tard"
        $Tailles.Remove($f.FullName)
      }
    }
  Start-Sleep -Seconds 15
}
`;
}

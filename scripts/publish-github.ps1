$ErrorActionPreference = "Stop"

param(
  [string]$RepositoryUrl = "https://github.com/sebastianescudero90-oss/finanzas-personales-.git",
  [string]$Branch = "main",
  [string]$CommitMessage = "Initial project import"
)

if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
  throw "Git no esta instalado o no esta disponible en PATH."
}

$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

if (-not (Test-Path ".git")) {
  git init
}

$currentBranch = git branch --show-current 2>$null
if (-not $currentBranch) {
  git checkout -b $Branch
} elseif ($currentBranch -ne $Branch) {
  git branch -M $Branch
}

$hasRemote = git remote 2>$null | Select-String -Pattern "^origin$" -Quiet
if ($hasRemote) {
  git remote set-url origin $RepositoryUrl
} else {
  git remote add origin $RepositoryUrl
}

git add .

$hasChanges = git status --short
if (-not $hasChanges) {
  Write-Host "No hay cambios pendientes para publicar."
  exit 0
}

git commit -m $CommitMessage
git push -u origin $Branch

Write-Host "Proyecto publicado en $RepositoryUrl"

# 把 E:\DSH\whale 的代码同步到 profile 的 node_modules 副本。
# 只同步代码, 不碰 state.json / memory.json 等运行时数据。
$ErrorActionPreference = 'Stop'
$src = 'E:\DSH\whale'
$dst = 'E:\DSH\profiles\desktop\node_modules\dsh-whale'
foreach ($f in @('package.json','index.js','client.js','cordis.patch.yml','icon.svg')) {
  Copy-Item (Join-Path $src $f) (Join-Path $dst $f) -Force
}
foreach ($d in @('src','locale','docs')) {
  Copy-Item (Join-Path $src $d) (Join-Path $dst $d) -Recurse -Force
}
Write-Host "已同步 dsh-whale -> $dst"

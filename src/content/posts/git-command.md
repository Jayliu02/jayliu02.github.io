---
title: 'Git 常用指令'
author: Jay Liu
lang: 'zh-CN'
description: '一些常用的 Git 指令。'
pubDate: 2026-04-10
tags:
  - Git
  - Command
---

## 移除文件

```bash
git filter-repo `
    --path "py4dstem_final_complete_workflow_fixed.ipynb" `
    --invert-paths `
    --force
```

## 查看历史文件

```bash
git rev-list --objects --all |
    git cat-file --batch-check="%(objecttype) %(objectname) %(objectsize) %(rest)" |
    ForEach-Object {
        $parts = $_ -split ' ', 4

        if ($parts[0] -eq "blob") {
            [PSCustomObject]@{
                SizeMB = [math]::Round(([int64]$parts[2]) / 1MB, 2)
                Hash   = $parts[1]
                File   = if ($parts.Count -ge 4) { $parts[3] } else { "" }
            }
        }
    } |
    Sort-Object SizeMB -Descending |
    Select-Object -First 30 |
    Format-Table -AutoSize
```

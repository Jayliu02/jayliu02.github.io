---
title: 'Windows 批量文件重命名方法'
author: Jay Liu
lang: 'zh-CN'
description: '使用 PowerShell 批量重命名文件与文件夹的常用命令和注意事项。'
pubDate: 2026-09-19
tags:
  - Windows
  - PowerShell
  - automation
---

Windows 下使用 PowerShell 可以快速完成批量文件和文件夹重命名操作。

## 1. 打开 PowerShell

### 方法 1：资源管理器地址栏启动

1. 打开目标文件夹。
2. 点击顶部地址栏。
3. 输入：

```text
powershell.exe
```

4. 按 Enter。

PowerShell 会直接进入当前文件夹路径。

示例：

```powershell
PS D:\Data\Images>
```

### 方法 2：命令提示符启动

在目标文件夹地址栏输入：

```text
cmd
```

进入命令提示符后运行：

```cmd
powershell
```

---

## 2. Timeplapse 文件批量重命名

### 目标

将：

```text
Timeplapse_20230310_1-10.jpg
Timeplapse_20230310_1-20.jpg
```

修改为：

```text
0-10.jpg
0-20.jpg
```

### 命令

```powershell
Get-ChildItem "Timeplapse_20230310_1-*.jpg" | Rename-Item -NewName { $_.Name -replace '^Timeplapse_20230310_1-', '0-' }
```

### 效果

| 原文件名                     | 新文件名 |
| ---------------------------- | -------- |
| Timeplapse_20230310_1-10.jpg | 0-10.jpg |
| Timeplapse_20230310_1-20.jpg | 0-20.jpg |

---

## 3. LRT 图片批量去前缀和前导零

### 目标

将：

```text
LRT_00001.jpg
LRT_00461.jpg
```

修改为：

```text
1.jpg
461.jpg
```

### 命令

```powershell
Get-ChildItem "LRT_*.jpg" | Rename-Item -NewName { ([int]($_.BaseName -replace '^LRT_','')).ToString() + $_.Extension }
```

### 效果

| 原文件名      | 新文件名 |
| ------------- | -------- |
| LRT_00001.jpg | 1.jpg    |
| LRT_00461.jpg | 461.jpg  |
| LRT_00010.jpg | 10.jpg   |

说明：

- 自动删除 `LRT_` 前缀。
- 自动去除数字前面的 `0`。
- 保留 `.jpg` 扩展名。

---

## 4. 文件夹批量删除前缀

### 目标

将文件夹：

```text
20230121
20230215
20231230
```

删除前面的 `2023`：

```text
0121
0215
1230
```

### 命令

在这些文件夹所在的上一级目录打开 PowerShell：

```powershell
Get-ChildItem -Directory "2023*" | Rename-Item -NewName { $_.Name -replace '^2023','' }
```

### 效果

| 原文件夹 | 新文件夹 |
| -------- | -------- |
| 20230121 | 0121     |
| 20230215 | 0215     |
| 20231230 | 1230     |

---

## 5. 常用检查命令

### 查看当前目录文件

```powershell
Get-ChildItem
```

简写：

```powershell
ls
```

---

### 查看当前路径

```powershell
pwd
```

---

### 查看 PowerShell 程序位置

```cmd
where powershell
```

正常结果：

```text
C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe
```

---

## 6. 注意事项

### 6.1 批量修改前建议测试

先查看匹配文件：

```powershell
Get-ChildItem "LRT_*.jpg"
```

确认文件列表正确后，再执行 `Rename-Item`。

---

### 6.2 避免文件名冲突

如果目标名称已经存在，例如：

```text
1.jpg
```

而当前还有：

```text
LRT_00001.jpg
```

重命名可能失败。

建议提前检查：

```powershell
Test-Path "1.jpg"
```

---

### 6.3 PowerShell 路径问题

如果输入：

```text
powershell
```

进入了：

```text
D:\Documents\PowerShell
```

说明当前目录存在同名文件夹。

推荐使用：

```text
powershell.exe
```

启动 PowerShell。

---

## 7. 推荐工作流程

1. 打开目标文件夹。
2. 地址栏输入：

```text
powershell.exe
```

3. 使用 `Get-ChildItem` 检查文件。
4. 执行 `Rename-Item` 批量修改。
5. 使用资源管理器确认结果。

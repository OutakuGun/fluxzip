# FluxZip 流光压缩

FluxZip 是一款 Windows 压缩/解压工具，暗色霓虹风界面，可识别 30 多种压缩格式。

## 安装

运行 `dist\FluxZip-Setup-1.0.0.exe`，按向导操作即可。安装程序按当前用户安装，不需要管理员权限，可以自选安装目录。安装完成后会：

- 在桌面和开始菜单创建“FluxZip 流光压缩”快捷方式；
- 在资源管理器右键菜单里添加两组菜单（Windows 11 在“显示更多选项”中）：
  - 对压缩包：**FluxZip 解压** → 智能解压到此处 / 解压到同名文件夹 / 解压到当前位置 / 用 FluxZip 打开
  - 对任意文件或文件夹：**FluxZip 压缩** → 压缩成 ZIP / 压缩成 7Z / 压缩选项…
- 关联 7z、rar、tar、tgz、gz、xz、bz2、zst 等扩展名，双击即可打开（ZIP、ISO 仍保留 Windows 默认打开方式）。

卸载：在“设置 → 应用”里卸载 FluxZip，右键菜单会被一并清除。

> 安装包没有代码签名，首次运行时 Windows SmartScreen 可能提示“未知发布者”，点“更多信息 → 仍要运行”即可。

## 使用

- **拖放**：把文件拖进窗口，左半边松手 = 解压，右半边松手 = 压缩。
- **智能解压**：压缩包里只有一个文件夹时直接放出，否则自动新建同名文件夹，避免文件散落或出现套娃文件夹。
- **密码**：加密的压缩包会弹窗要密码；密码错误会提示重新输入。
- **乱码修复**：老 ZIP 包文件名乱码时，在“文件名编码”里切换 GBK / Big5 / Shift-JIS 等即可。
- **完整性校验**：“校验完整性”会把数据完整读一遍，检查 CRC。
- **任务中心**：最多同时执行 2 个任务，可以取消；任务栏图标同步显示进度，后台完成时发送系统通知。

## 格式支持

| 类别 | 解压 | 压缩 |
| --- | --- | --- |
| ZIP（含 jar/apk/docx 等）、7Z | 支持，含密码、分卷 | 支持，AES-256 加密、分卷、7Z 文件名加密 |
| RAR4 / RAR5 | 支持，含密码 | 需安装 WinRAR（RAR 是专有格式） |
| TAR、TAR.GZ、TAR.XZ、TAR.BZ2、TAR.ZST、TAR.BR | 支持 | 支持 |
| TAR.LZMA、TAR.LZ、TAR.Z | 支持 | — |
| GZ、XZ、BZ2、ZST、BR（单文件） | 支持 | 支持（仅单个文件） |
| LZMA（单文件）、CAB、ISO、CPIO、XAR/PKG、AR、DEB、RPM、LZH/LHA、7z/zip 分卷（.001） | 支持 | — |
| WIM、MSI、DMG、VHD/VHDX、ARJ、CHM、单文件 LZ / Z | 装了 [7-Zip](https://www.7-zip.org/) 后自动启用 | — |

格式按文件内容（魔数）识别，扩展名写错也能正确处理。

### 引擎

| 组件 | 负责 |
| --- | --- |
| 内置 7-Zip（7za 21.07） | ZIP、7Z、TAR、GZ、BZ2、XZ、LZMA、CAB、分卷；TAR.* 通过流水线处理 |
| Node 原生 zlib | Zstandard、Brotli、gzip 数据流 |
| UnRAR WebAssembly（node-unrar-js） | RAR4 / RAR5 |
| Windows 自带 libarchive（bsdtar） | ISO、CPIO、XAR、AR、DEB、RPM、LZH、TAR.LZ、TAR.Z |
| 系统 7-Zip（可选） | 检测到后接管所有格式（RAR 也改由它处理） |
| WinRAR（可选） | 检测到后可创建 RAR |

### 已知限制

- ZIP 密码只能使用 ASCII 字符（ZIP 规范对中文密码的兼容性很差）；需要中文密码请用 7Z。
- Windows 自带的 libarchive 无法处理超出系统代码页的文件名。遇到这种情况（ISO/CPIO 等冷门格式里含有特殊字符的文件名），FluxZip 会提示安装 7-Zip。
- 内置 RAR 解码器不支持 RAR 多分卷压缩包；安装 7-Zip 后可以处理。

## 开发

```powershell
npm install
npm start            # 运行
npm test             # 引擎往返测试（ZIP/7Z/TAR.*/单文件流/密码/分卷/编码/损坏/取消）
npm run icon         # 重新生成图标
npm run dist         # 打包安装程序到 dist\
```

目录结构：

```
src/main/engine.js     压缩/解压/列表/校验核心（不依赖 Electron，可单独测试）
src/main/formats.js    格式表、魔数识别、引擎路由
src/main/backends.js   引擎定位（7za、系统 7-Zip、WinRAR、bsdtar）
src/main/rarworker.js  RAR 解码工作线程
src/main/jobs.js       任务队列、进度、取消
src/main/main.js       窗口、IPC、命令行与右键菜单入口
src/renderer/          界面（HTML/CSS/JS）
build/installer.nsh    安装程序的右键菜单注册脚本
```

命令行参数（右键菜单使用）：`--x-smart`、`--x-folder`、`--x-here`、`--add-zip`、`--add-7z`、`--add`、`--open`，后面跟文件路径；多选时多个进程会被单实例机制合并成一批。

# 项目图标备份

当前使用紫色版本。每套都保留 SVG、192×192 PNG 和 512×512 PNG。

- `project-original/`：项目初版（`f91d4fd`）的紫色渐变圆角方块、白色 Lucide GitBranch 分支图标。这才是项目最初的图标。
- `purple/`：当前使用的系统主紫色圆底、浅紫连线、白色节点。
- `blue-original/`：中间尝试的深色圆底、蓝色网络图标，不是项目初版图标。

初版目录还保留了当时的 HTML、CSS（包括阴影）和 Lucide 许可，便于完整恢复原始组件外观。SVG / PNG 是方便替换使用的独立图标，不包含组件外部阴影。

备份放在 `public` 之外，避免被打包进离线缓存。页面侧栏使用 `src/assets/brand.svg`，构建时随内容更新资源地址；浏览器标签页和安装版应用使用 `public` 中的当前版本。

在项目根目录执行以下 PowerShell 命令，即可把所有入口恢复为项目初版分支图标：

```powershell
Copy-Item -Path assets/branding/project-original/icon.svg, assets/branding/project-original/icon-192.png, assets/branding/project-original/icon-512.png -Destination public -Force
Copy-Item -Path assets/branding/project-original/icon.svg -Destination src/assets/brand.svg -Force
```

切回当前紫色网络图标时，把两条命令中的 `project-original` 改为 `purple`。切换后重新构建并部署；浏览器和已安装应用的图标缓存可能不会立即刷新。

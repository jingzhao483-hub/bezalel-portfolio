#!/bin/zsh
cd "/Users/jingjingzhao/.gemini/antigravity/scratch/Bezalel" || exit 1
export PATH="/usr/local/bin:$PATH"
/usr/local/bin/node scripts/keepalive.mjs --daemon
sleep 1
open "http://127.0.0.1:4177/desktop.html"
echo "Bezalel (映序) 后台守护服务已启动！"

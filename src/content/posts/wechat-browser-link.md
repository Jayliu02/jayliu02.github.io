---
title: '浏览器打开微信链接问题记录'
author: Jay Liu
lang: 'zh-CN'
description: '外部浏览器打开微信链接被 UA 校验拦截的问题分析与解决记录。'
pubDate: 2024-01-01
tags:
  - WeChat
  - web
  - debugging
---

## 问题

在使用外部浏览器打开微信内的部分链接进行调试工作时，原链接加载1s后跳转至外部链接，并出现“请在微信客户端打开链接”的提示。

[![image-20240828183053567](https://pic.imgdb.cn/item/66db1b4dd9c307b7e9aa9ec1.png)](https://pic.imgdb.cn/item/66db1b4dd9c307b7e9aa9ec1.png)

## 解决思路

对外部链接的源代码进行分析后发现，“请在微信客户端打开链接”的提示源于跳转后链接内代码对浏览器`ua`的判断，若`ua`内没有`micromessenger`的字样则进行该提示，所以单纯修改`ua`无法解决上述跳转问题。

```html
<!DOCTYPE html>
<html>
  <head>
    <meta
      name="viewport"
      content="width=device-width, initial-scale=1, user-scalable=0"
    />
  </head>
  <body>
    <script type="text/javascript">
      var ua = navigator.userAgent.toLowerCase();
      var isWeixin = ua.indexOf('micromessenger') != -1;
      var isAndroid = ua.indexOf('android') != -1;
      var isIos = ua.indexOf('iphone') != -1 || ua.indexOf('ipad') != -1;
      if (!isWeixin) {
        document.head.innerHTML =
          '<title>抱歉，出错了</title><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, user-scalable=0"><link rel="stylesheet" type="text/css" href="https://res.wx.qq.com/open/libs/weui/0.4.1/weui.css">';
        document.body.innerHTML =
          '<div class="weui_msg"><div class="weui_icon_area"><i class="weui_icon_info weui_icon_msg"></i></div><div class="weui_text_area"><h4 class="weui_msg_title">请在微信客户端打开链接</h4></div></div>';
      }
    </script>
  </body>
</html>
```

进一步地，考虑到使用微信链接时不可避免的涉及到登录微信账号，那么在进入链接时必然存在对账号合法性的判断。此处使用`fiddler`进行抓包获取登录`header`信息并提取，以匿名聊天为例，具体操作为：

1. 电脑登录微信，点击进入此链接；
2. 打开`fiddler`，通过`ctrl`+`X`清楚页面信息；
3. 刷新1中的链接，返回`fiddler`，在`Insepectors`内的`Raw`判断跳转链接，此处为跳转链接。当然，由于此时还没有添加登录信息，网页会显示“您还没有登录”；
4. 同样在`Raw`内可以看到一系列键值对信息，这便是所需的`header`，在`Inspectors`的`Headers`也可以看到；
5. 使用`Chrome`浏览器的`Modheader`拓展将4中的信息填入，之后便可以进入3中跳转的链接；

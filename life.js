"use strict";
const yuan=n=>"¥"+(n/100).toLocaleString("zh-CN",{minimumFractionDigits:2,maximumFractionDigits:2});
const progress=(now,goal)=>`<progress value="${Math.min(now,goal)}" max="${goal||1}"></progress>`;

/* 全局类型补充（无第三方环境声明文件时的自维护面） */
declare global {
  interface Window {
    /** 安卓返回键钩子：MainActivity.onBackPressed 经 evaluateJavascript 调用；
     *  返回 true=前端已消费（关闭了弹层），false=交壳继续后退/退出。 */
    __onBackPressed?: () => boolean;
  }
}

export {};

/*
 * personas.js — MBTI 人格形象与表情配置
 * 图片：assets/personas/clean/*.png（裁掉底部字母，眼睛已抹平以便叠加动画）
 * eyes: 眼睛坐标/半径/肤色；mouth: 嘴部坐标（用于说话、微笑）；greet: 出场问候
 * style: teeth（露牙笑）/ talk（说话）/ smile（抿嘴笑）
 */
window.PERSONAS = {
  INTJ: { src: "assets/personas/clean/INTJ.png", w: 1098, h: 1107, eyes: [{ x: 665.0, y: 411.5, r: 13.0, skin: "#debfaf" }, { x: 745.0, y: 424.5, r: 12.0, skin: "#d8b7a8" }], mouth: null, greet: "来啦。", style: "smile", avatar: { w: 105, top: -9, left: -15 } },
  INTP: { src: "assets/personas/clean/INTP.png", w: 868, h: 1061, eyes: [{ x: 564.5, y: 318.5, r: 9.0, skin: "#e6c7b4" }, { x: 649.0, y: 287.5, r: 10.0, skin: "#e6c7b4" }], mouth: { x: 596, y: 405, w: 50, h: 26 }, greet: "……你好。", style: "talk", avatar: { w: 90, top: -13, left: -18 } },
  ENTJ: { src: "assets/personas/clean/ENTJ.png", w: 1218, h: 1096, eyes: [{ x: 587.0, y: 299.5, r: 12.0, skin: "#e2c6b4" }, { x: 681.5, y: 284.5, r: 13.0, skin: "#bba491" }], mouth: { x: 644, y: 404, w: 72, h: 37 }, greet: "来了，开始吧。", style: "talk", avatar: { w: 110, top: -2, left: -2 } },
  ENTP: { src: "assets/personas/clean/ENTP.png", w: 1280, h: 1141, eyes: [{ x: 629.0, y: 315.0, r: 10.5, skin: "#e3c7b4" }, { x: 717.5, y: 313.0, r: 10.0, skin: "#e6c9b5" }], mouth: { x: 656, y: 426, w: 89, h: 24 }, greet: "哟，终于来啦？", style: "teeth", avatar: { w: 120, top: -10, left: -3 } },
  INFJ: { src: "assets/personas/clean/INFJ.png", w: 1130, h: 1202, eyes: [{ x: 585.0, y: 368.5, r: 12.0, skin: "#e0c2b1" }, { x: 673.5, y: 350.5, r: 12.0, skin: "#dbb5a2" }], mouth: null, greet: "来啦，慢慢看。", style: "smile", avatar: { w: 103, top: -13, left: -6 } },
  INFP: { src: "assets/personas/clean/INFP.png", w: 771, h: 935, eyes: [{ x: 452.0, y: 196.0, r: 11.5, skin: "#e2c0a7" }, { x: 515.0, y: 173.0, r: 10.5, skin: "#ddc1ac" }], mouth: { x: 500, y: 266, w: 60, h: 28 }, greet: "你好呀…", style: "smile", avatar: { w: 78, top: 2, left: -10 } },
  ENFJ: { src: "assets/personas/clean/ENFJ.png", w: 716, h: 1054, eyes: [{ x: 324.0, y: 243.5, r: 11.0, skin: "#e5c4b0" }, { x: 444.5, y: 244.0, r: 11.0, skin: "#e4c0ae" }], mouth: { x: 383, y: 320, w: 138, h: 26 }, greet: "来啦，快坐～", style: "teeth", avatar: { w: 65, top: 2, left: -2 } },
  ENFP: { src: "assets/personas/clean/ENFP.png", w: 1087, h: 1123, eyes: [{ x: 721.5, y: 371.5, r: 13.0, skin: "#e1c2a6" }, { x: 796.5, y: 389.0, r: 11.0, skin: "#e6c7b4" }], mouth: { x: 747, y: 478, w: 86, h: 32 }, greet: "来啦来啦～！", style: "teeth", avatar: { w: 111, top: -17, left: -22 } },
  ISTJ: { src: "assets/personas/clean/ISTJ.png", w: 1236, h: 1181, eyes: [{ x: 620.5, y: 301.5, r: 9.0, skin: "#e1c5b9" }, { x: 726.0, y: 281.0, r: 10.5, skin: "#d9c2b8" }], mouth: { x: 683, y: 405, w: 87, h: 22 }, greet: "您好，请坐。", style: "smile", avatar: { w: 111, top: -9, left: -5 } },
  ISFJ: { src: "assets/personas/clean/ISFJ.png", w: 708, h: 858, eyes: [], mouth: null, greet: "来啦，路上辛苦了吧。", style: "smile", avatar: { w: 79, top: 2, left: 0 } },
  ISTP: { src: "assets/personas/clean/ISTP.png", w: 770, h: 957, eyes: [], mouth: null, greet: "嗯，来了。", style: "smile", avatar: { w: 77, top: 2, left: 0 } },
  ISFP: { src: "assets/personas/clean/ISFP.png", w: 1002, h: 1087, eyes: [{ x: 668.0, y: 402.0, r: 10.5, skin: "#dfbaa7" }, { x: 739.0, y: 380.5, r: 9.0, skin: "#d9b6a0" }], mouth: { x: 718, y: 463, w: 76, h: 37 }, greet: "嗨…", style: "smile", avatar: { w: 102, top: -14, left: -21 } },
  ESFP: { src: "assets/personas/clean/ESFP.png", w: 1203, h: 1061, eyes: [], mouth: null, greet: "Hi～！", style: "teeth", avatar: { w: 135, top: -22, left: -5 } },
};

/* ESTJ / ESFJ / ESTP 暂无插画，用同色系形象占位，文案与表情仍按真实类型 */
window.PERSONA_FALLBACK = { ESTJ: "ENTJ", ESFJ: "ENFJ", ESTP: "ESFP" };

window.PERSONA_ARCHETYPE = {
  INTJ: "远见卓识的规划者",
  INTP: "逻辑缜密的分析者",
  ENTJ: "目标明确的指挥者",
  ENTP: "敏捷善辩的创新者",
  INFJ: "洞察人心的引导者",
  INFP: "富有理想的调和者",
  ENFJ: "富有感染力的领导者",
  ENFP: "充满创意的激励者",
  ISTJ: "务实可靠的执行者",
  ISFJ: "细致体贴的守护者",
  ISTP: "冷静灵活的问题解决者",
  ISFP: "温和细腻的实践者",
  ESTJ: "高效务实的组织者",
  ESFJ: "热心周到的支持者",
  ESTP: "果敢灵活的实干家",
  ESFP: "热情活跃的带动者",
};

/* 每个类型的问候语与表情风格（含暂无插画的 3 型） */
window.PERSONA_EXPR = {
  INTJ: { greet: "来啦。", style: "smile" },
  INTP: { greet: "……你好。", style: "talk" },
  ENTJ: { greet: "来了，开始吧。", style: "talk" },
  ENTP: { greet: "哟，终于来啦？", style: "teeth" },
  INFJ: { greet: "来啦，慢慢看。", style: "smile" },
  INFP: { greet: "你好呀…", style: "smile" },
  ENFJ: { greet: "来啦，快坐～", style: "teeth" },
  ENFP: { greet: "来啦来啦～！", style: "teeth" },
  ISTJ: { greet: "您好，请坐。", style: "smile" },
  ISFJ: { greet: "来啦，路上辛苦了吧。", style: "smile" },
  ISTP: { greet: "嗯，来了。", style: "smile" },
  ISFP: { greet: "嗨…", style: "smile" },
  ESTJ: { greet: "来了，我们开始。", style: "talk" },
  ESFJ: { greet: "来啦来啦～", style: "teeth" },
  ESTP: { greet: "嘿，来了？", style: "teeth" },
  ESFP: { greet: "Hi～！", style: "teeth" }
};

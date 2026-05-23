let video;
let handPose;
let hands = [];
let gameState = "START_SCREEN"; // START_SCREEN, WAITING, COUNTING, RESULT, GAMEOVER
let playerChoice = "";
let aiChoice = "";
let resultMsg = "";
let playerScore = 0;
let aiScore = 0;
let playerHP = 100; // 新增：玩家血量
let aiHP = 100;     // 新增：AI 血量
let screenShake = 0; // 新增：螢幕震動強度
let gridOffset = 0;  // 新增：網格位移
let holdTimer = 0;
let particles = [];  // 新增：粒子陣列
let lightningTimer = 0; // 新增：閃電計時器
let lastGesture = "";
let exitTimer = 0; // 新增：退出遊戲的計時器
const HOLD_DURATION = 3000; 

// 穩定機制變數
let gestureBuffer = [];
const BUFFER_SIZE = 10; // 紀錄最近 10 幀的結果 (約 0.3 秒)
let smoothedGesture = "";

let fps = 0; // For FPS counter

function preload() {
  // 載入模型，這版本載入極快，明確指定使用 mediapipe 運行時
  handPose = ml5.handPose({ maxHands: 1, flipped: true, runtime: "mediapipe" });
}

function setup() {
  // 擴大畫布以容納兩個畫面：左側玩家，右側 AI
  createCanvas(1200, 600);
  pixelDensity(1); 
  video = createCapture(VIDEO, { flipped: true });
  video.size(640, 480);
  video.hide();

  // 在背景持續偵測
  handPose.detectStart(video, results => { hands = results; });
  textFont('標楷體');
  textAlign(CENTER, CENTER);
  textSize(20); // Set a default text size for UI
}

function draw() {
  // 處理螢幕震動
  if (screenShake > 0) {
    translate(random(-screenShake, screenShake), random(-screenShake, screenShake));
    screenShake *= 0.9;
  }

  // 街機風格漸變背景
  drawArcadeBackground();

  if (gameState === "START_SCREEN") {
    drawStartScreen();
    drawCRTEffect();
    return;
  }

  // 在螢幕框繪製前繪製閃電特效
  drawLightning();

  // 設定畫面參數，確保兩個螢幕平行且對稱
  let screenW = 500;
  let screenH = 375;
  let yOffset = 150;

  // --- 1. 左側：玩家螢幕 ---
  push();
  translate(70, yOffset);
  drawArcadeFrame(0, 0, screenW, screenH, "#FFCC00", "#AA8800", "1P - 玩家");
  image(video, 0, 0, screenW, screenH);
  if (hands.length > 0) {
    scale(screenW / 640, screenH / 480);
    drawKeypoints(hands[0]);
  }
  pop();

  // --- 2. 右側：AI 螢幕 ---
  push();
  translate(width - screenW - 70, yOffset);
  drawArcadeFrame(0, 0, screenW, screenH, "#FF0033", "#990022", "AI - 電腦");
  drawAIBoard(0, 0, screenW, screenH);
  pop();

    // 繪製粒子效果
    updateAndDrawParticles();

  // --- 3. 遊戲邏輯與 UI ---
  if (gameState === "GAMEOVER") {
    drawGameOverOverlay();
  } else {
    updateGameLogic();
  }

  drawUI();
  drawCRTEffect(); // 強化版掃描線與暗角
}

function updateGameLogic() {
  if (hands.length > 0) {
    let rawGesture = detectGesture(hands[0]);
    updateSmoothedGesture(rawGesture);
    handleLogic(smoothedGesture);
  } else {
    gestureBuffer = [];
    smoothedGesture = "";
    if (gameState === "COUNTING") { 
      gameState = "WAITING";
      holdTimer = 0;
    }
  }
  
  // 檢查勝負
  if ((playerHP <= 0 || aiHP <= 0) && gameState !== "RESULT") {
    gameState = "GAMEOVER";
  }
}

// 街機背景：動態網格與漸變
function drawArcadeBackground() {
  background(15, 10, 25);
  
  // 繪製透視地板
  stroke(80, 50, 255, 150);
  strokeWeight(2);
  let horizon = 450;
  gridOffset = (gridOffset + 5) % 80;
  
  for (let i = -width; i < width * 2; i += 80) {
    line(width / 2, horizon, i + (gridOffset - 40), height);
  }
  for (let i = horizon; i < height; i += 20) {
    let y = i + (gridOffset % 20);
    line(0, y, width, y);
  }

  // 頂部與底部裝飾條
  noStroke();
  fill(30, 0, 40);
  rect(0, 0, width, 120);
  fill(0, 0, 0, 100);
  rect(0, height - 120, width, 120);
}

function drawArcadeFrame(x, y, w, h, col1, col2, label) {
  push();
  // 像素立體多重外框
  rectMode(CORNER);
  noStroke();
  fill(20); rect(x - 15, y - 15, w + 30, h + 30); // 陰影層
  fill(col2); rect(x - 10, y - 10, w + 20, h + 20); // 邊緣層
  fill(col1); rect(x - 5, y - 5, w + 10, h + 10); // 表面層

  // 標題條與標籤
  fill(0);
  rect(x, y - 45, w, 40);
  drawPixelText(label, x + w/2, y - 25, 20, "#FFF");
  
  // 螢幕內部玻璃反光
  fill(255, 255, 255, 15);
  rect(x, y, w, h);
  pop();
}

// 穩定機制：統計緩衝區中出現次數最多的手勢
function updateSmoothedGesture(newGesture) {
  gestureBuffer.push(newGesture);
  if (gestureBuffer.length > BUFFER_SIZE) {
    gestureBuffer.shift();
  }

  let counts = {};
  let maxCount = 0;
  let mostFrequent = "";
  
  for (let g of gestureBuffer) {
    counts[g] = (counts[g] || 0) + 1;
    if (counts[g] > maxCount) {
      maxCount = counts[g];
      mostFrequent = g;
    }
  }
  smoothedGesture = mostFrequent;
}

function detectGesture(hand) {
  let kp = hand.keypoints;

  // 取得手腕位置作為核心參考點
  const wrist = kp[0];
  
  // 定義一個簡單的距離計算函式
  const getD = (p1, p2) => dist(p1.x, p1.y, p2.x, p2.y);

  // 判定四指是否伸直：指尖(8, 12, 16, 20)到手腕的距離 
  // 是否明顯大於指節(6, 10, 14, 18)到手腕的距離。
  // 這樣做的好處是即使手掌翻轉或橫著比，判定依然有效。
  let fUp = [
    getD(kp[8], wrist) > getD(kp[6], wrist) * 1.12,  // 食指
    getD(kp[12], wrist) > getD(kp[10], wrist) * 1.12, // 中指
    getD(kp[16], wrist) > getD(kp[14], wrist) * 1.12, // 無名指
    getD(kp[20], wrist) > getD(kp[18], wrist) * 1.12  // 小指
  ];

  // 拇指與食指尖的距離，用於 OK 判定
  let okDist = getD(kp[4], kp[8]);

  // --- 邏輯判定加強版 ---

  // 1. 布 (Paper): 四根手指都伸直
  if (fUp[0] && fUp[1] && fUp[2] && fUp[3]) return "布"; 

  // 2. 剪刀 (Scissors): 食指和中指伸直，無名指和小指彎曲
  if (fUp[0] && fUp[1] && !fUp[2] && !fUp[3]) return "剪刀"; 

  // 3. 石頭 (Rock) 或 讚 (Like): 四指皆彎曲
  if (!fUp[0] && !fUp[1] && !fUp[2] && !fUp[3]) { 
    // 如果拇指尖在第三關節之上，且高於食指根部，判定為「讚」
    // 讚通常是向上比，所以此處保留 Y 座標判定輔助
    if (kp[4].y < kp[3].y && kp[4].y < kp[5].y) return "讚"; 
    return "石頭";
  }

  // 4. OK 手勢: 拇指尖與食指尖碰觸，且其他手指(中、無名)伸展
  if (okDist < 45 && fUp[1] && fUp[2]) return "OK"; 

  return "";
}

function handleLogic(gesture) {
  if (gameState === "WAITING") {
    if (["石頭", "剪刀", "布"].includes(gesture)) {
      gameState = "COUNTING";
      lastGesture = gesture;
      holdTimer = millis();
    }
  } else if (gameState === "COUNTING") {
    if (gesture !== lastGesture) {
      gameState = "WAITING";
      holdTimer = 0;
    } else {
      if (millis() - holdTimer > HOLD_DURATION) {
        executeBattle(gesture);
      }
    }
  } else if (gameState === "RESULT") {
    if (gesture === "OK") {
      lastGesture = "";
      exitTimer = 0;
      gameState = "WAITING";
    } else if (gesture === "讚") {
      if (exitTimer === 0) exitTimer = millis();
      if (millis() - exitTimer > 1500) { // 必須比讚維持 1.5 秒才會退出
        gameState = "GAMEOVER";
      }
    } else {
      exitTimer = 0;
    }
  }
}

function executeBattle(move) {
  playerChoice = move;
  aiChoice = random(["石頭", "剪刀", "布"]);
  if (playerChoice === aiChoice) {
    resultMsg = "雙方平手！";
  } else if ((playerChoice === "石頭" && aiChoice === "剪刀") ||
             (playerChoice === "剪刀" && aiChoice === "布") ||
             (playerChoice === "布" && aiChoice === "石頭")) {
    resultMsg = "玩家 攻擊！";
    screenShake = 20; // 玩家贏時震動
      lightningTimer = 15; // 觸發背景閃電動畫 (15幀)
      // 在 AI 螢幕中央觸發像素爆炸 (計算右側螢幕中心座標)
      spawnExplosion(width - 500 / 2 - 70, 150 + 375 / 2, "#FFCC00");
    playerScore++;
    aiHP -= 20;
  } else {
    resultMsg = "電腦 攻擊！";
    screenShake = 20; // 電腦贏時震動
    aiScore++;
    playerHP -= 20;
  }
  gameState = "RESULT";
}

function drawUI() {
  // 血條 UI
  drawHealthBars();

  // 對決標題縮放動畫
  let vsScale = 1.0 + sin(frameCount * 0.1) * 0.1;
  fill(0, 100); rect(width/2 - 120, 20, 240, 80, 10);
  drawPixelText("對 決", width / 2, 60, 52 * vsScale, "#FFF", "#FF3131");

  if (gameState === "WAITING") {
    if (frameCount % 60 < 30) {
      drawPixelText("1P READY", width / 2 - 220, height / 2, 35, "#FFCC00");
      drawPixelText("請伸出手勢開始對決", width / 2, height - 70, 26, "#FFCC00", "#000");
    }
    if (hands.length === 0) {
      drawPixelText("<<< 等待偵測中 >>>", width / 2, height / 2 + 200, 18, "#777", false);
    }
  } else if (gameState === "COUNTING") {
    let remaining = ceil((HOLD_DURATION - (millis() - holdTimer)) / 1000);
    drawPixelText("預備？", width / 2, height / 2 - 100, 40, "#FFCC00");
    drawPixelText(remaining, width / 2, height / 2, 120, "#FFF", "#FF6600");
    drawPixelText("請保持手勢！", width / 2, height - 40, 24, "#FF4757", "#000");
  } else if (gameState === "RESULT") {
    drawResultOverlay();
  }
}

function drawHealthBars() {
  let barW = 460;
  let barH = 34;
  let py = 100; // 下移血條位置，為上方頭像留空間

  // --- 1P 玩家區域 ---
  // 頭像與名稱 (位於血條上方)
  drawAvatar(85, py - 55, "#FFCC00", true);
  drawPixelText("1P 玩家", 210, py - 55, 26, "#FFCC00", "#000");

  // 血條元件 (白色像素外框 + 黑色空血背景)
  stroke(255); // 白色硬邊
  strokeWeight(4);
  fill(0); // 黑色底色代表空血區域
  rect(50, py, barW, barH);
  
  noStroke();
  fill("#FF0000"); // 純紅血量
  rect(50, py, map(playerHP, 0, 100, 0, barW), barH);
  drawPixelText("HP: " + playerHP, 110, py + 17, 20, "#FFF", "#000");
  
  // --- CPU 電腦區域 ---
  // 頭像與名稱
  drawAvatar(width - 85, py - 55, "#FF3131", false);
  drawPixelText("AI 電腦", width - 210, py - 55, 26, "#FF3131", "#000");

  // 血條元件 (白色像素外框 + 鏡像扣除邏輯)
  let cpuX = width - 50 - barW;
  stroke(255);
  strokeWeight(4);
  fill(0);
  rect(cpuX, py, barW, barH);

  noStroke();
  fill("#FF0000");
  let currentAiW = map(aiHP, 0, 100, 0, barW);
  rect(width - 50 - currentAiW, py, currentAiW, barH);
  drawPixelText("HP: " + aiHP, width - 110, py + 17, 20, "#FFF", "#000");
}

/**
 * 繪製像素風格小頭像
 */
function drawAvatar(x, y, col, isPlayer) {
  push();
  translate(x, y);
  rectMode(CENTER);
  
  // 機台螢幕外框與陰影
  noStroke();
  fill(40);
  rect(0, 0, 66, 66, 3);
  fill(15);
  rect(0, 0, 58, 58, 2);

  if (isPlayer) {
    // --- 1P 英雄角色 ---
    // 皮膚
    fill("#FFDBAC");
    rect(0, 5, 35, 35);
    // 亂髮 (深褐色)
    fill("#3D2B1F");
    rect(0, -10, 45, 18);
    rect(-18, 0, 10, 25);
    rect(18, 0, 10, 25);
    // 戰鬥護目鏡 (紅色發光)
    fill("#FF0033");
    rect(0, -2, 38, 10);
    fill(255, 180);
    rect(-10, -2, 6, 4); // 鏡片反光點
  } else {
    // --- AI 機器人角色 ---
    // 金屬頭殼 (深灰色)
    fill("#707080");
    rect(0, 0, 40, 40);
    fill("#4A4A58");
    rect(0, 15, 45, 12); // 強化下顎
    // 邪惡紅眼
    fill("#FF3131");
    rect(-10, -5, 10, 10);
    rect(10, -5, 10, 10);
    // 運算能量流 (動態閃爍)
    if (frameCount % 40 < 20) {
      fill("#00F0FF");
      rect(0, 10, 20, 4);
    }
  }

  // 最外層硬邊像素勾邊
  stroke(255);
  strokeWeight(2);
  noFill();
  rect(0, 0, 60, 60);
  pop();
}

function drawResultOverlay() {
  let resColor = resultMsg.includes("玩家") ? "#FFCC00" : "#FF0033";
  // 對決結果大字
  drawPixelText(resultMsg, width / 2, height / 2, 120, resColor, "#000");
  
  let exitMsg = "👍 退出遊戲";
  if (exitTimer > 0) {
    let progress = floor(map(millis() - exitTimer, 0, 1500, 0, 100));
    exitMsg = `退出中 ${min(progress, 100)}%`;
  }
  
  push();
  translate(width / 2, height - 110);
  drawPixelText("👌 下一回合", -280, 0, 36, "#2ED573", "#000");
  drawPixelText(exitMsg, 280, 0, 36, "#FF4757", "#000");
  pop();
}

function drawGameOverOverlay() {
  push();
  fill(0, 220);
  rect(0, 0, width, height);
  let finalWinner = playerHP > aiHP ? "玩家 最終勝利" : "AI 電腦 最終勝利";
  drawPixelText(finalWinner, width / 2, height / 2 - 50, 80, "#FFCC00", "#330000");
  drawPixelText("遊戲結束", width / 2, height / 2 + 50, 40, "#FF4757");
  drawPixelText("重新整理頁面以再次挑戰", width / 2, height / 2 + 150, 18, "#777", false);
  pop();
}

function drawAIBoard(x, y, w, h) {
  push();
  // 深色科技底色
  fill(10, 5, 20);
  rect(x, y, w, h);
  
  // 背景科技網格
  stroke(50, 100, 255, 25);
  strokeWeight(1);
  for (let i = 0; i <= w; i += 50) line(x + i, y, x + i, y + h);
  for (let j = 0; j <= h; j += 50) line(x, y + j, x + w, y + j);

  // 動態紅光掃描線
  stroke(255, 0, 100, 40);
  let scanY = (frameCount * 3) % h;
  line(x, y + scanY, x + w, y + scanY);

  if (gameState === "RESULT") {
    drawAISymbol(aiChoice, x + w / 2, y + h / 2);
  } else if (gameState === "COUNTING") {
    let symbols = ["✊", "✌️", "🖐️"];
    let idx = floor(millis() / 100) % 3;
    drawAISymbol(symbols[idx] === "✊" ? "石頭" : (symbols[idx] === "✌️" ? "剪刀" : "布"), x + w / 2, y + h / 2);
    drawPixelText("計算對策中...", x + w / 2, y + h / 2 + 120, 18, "#FF4757", "#000");
  } else {
    drawPixelText("等待挑戰者", x + w / 2, y + h / 2, 24, "#444", false);
  }
  pop();
}

/**
 * 繪製開場遊戲說明頁面
 */
function drawStartScreen() {
  fill(0, 230);
  rect(0, 0, width, height);

  // 1. 遊戲標題 (置頂跳動)
  let titleJump = sin(frameCount * 0.1) * 10;
  drawGlowText("終極猜拳街機", width / 2, 65 + titleJump, 95, "#FF3131");

  // 2. 說明標題
  drawGlowText("【 遊 戲 說 明 】", width / 2, 175, 42, "#00F0FF");

  // 3. 說明列表 (自動排版避開重疊)
  let instructions = [
    "🖐 伸直五指：代表出「布」",
    "✊ 緊握拳頭：代表出「石頭」",
    "✌ 伸出食中指：代表出「剪刀」",
    "⌛ 保持動作 3 秒，系統即會確認出拳",
    "❤️ 消耗 AI 血量至歸零，即可獲得最終勝利！",
    "👌 結算畫面：手比「OK」即可繼續下一局",
    "👍 結算畫面：手比「讚」即可結束遊戲退出"
  ];

  let startY = 215;
  let spacing = 35; // 固定間距
  textSize(24);
  fill(255);
  noStroke();
  for (let i = 0; i < instructions.length; i++) {
    text(instructions[i], width / 2, startY + i * spacing);
  }

  // 開始遊戲按鈕
  let bx = width / 2;
  let by = 500;
  let bw = 320;
  let bh = 85;

  // 簡單的懸停變色效果
  let isHover = mouseX > bx - bw / 2 && mouseX < bx + bw / 2 && mouseY > by - bh / 2 && mouseY < by + bh / 2;
  
  stroke("#FF00FF");
  strokeWeight(6);
  fill(isHover ? 60 : 30);
  rect(bx - bw / 2, by - bh / 2, bw, bh, 15);
  drawGlowText("開始對決", bx, by + 10, 45, "#FF00FF");
}

/**
 * 監聽點擊以切換遊戲狀態
 */
function mousePressed() {
  if (gameState === "START_SCREEN") {
    let bx = width / 2;
    let by = 500; // 同步 drawStartScreen 中的按鈕位置
    let bw = 320;
    let bh = 85;
    if (mouseX > bx - bw / 2 && mouseX < bx + bw / 2 && mouseY > by - bh / 2 && mouseY < by + bh / 2) {
      gameState = "WAITING";
    }
  }
}

/**
 * 粒子類別：產生像素方塊粒子
 */
function spawnExplosion(x, y, col) {
  for (let i = 0; i < 40; i++) {
    particles.push({
      pos: createVector(x, y),
      vel: p5.Vector.random2D().mult(random(2, 10)),
      lifespan: 255,
      color: col,
      size: random(4, 12)
    });
  }
}

/**
 * 更新並繪製所有粒子
 */
function updateAndDrawParticles() {
  for (let i = particles.length - 1; i >= 0; i--) {
    let p = particles[i];
    // 更新物理
    p.pos.add(p.vel);
    p.vel.mult(0.95); // 空氣阻力
    p.lifespan -= 7;  // 消失速度
    
    // 繪製像素方塊
    if (p.lifespan > 0) {
      noStroke();
      fill(red(p.color), green(p.color), blue(p.color), p.lifespan);
      rect(p.pos.x, p.pos.y, p.size, p.size);
    } else {
      particles.splice(i, 1);
    }
  }
}

function drawAISymbol(choice, cx, cy) {
  let emoji = "";
  let col = "#FFFFFF";
  // 配合手部偵測點的霓虹配色
  if (choice === "石頭") { emoji = "✊"; col = "#ff4757"; }
  else if (choice === "布") { emoji = "🖐️"; col = "#1e90ff"; }
  else if (choice === "剪刀") { emoji = "✌️"; col = "#ffa502"; }

  push();
  rectMode(CENTER);

  // 1. 底層發光與影子
  noStroke();
  fill(0, 150);
  rect(cx + 10, cy + 10, 240, 240);
  
  // 2. 主面板
  fill(30, 30, 50, 220);
  stroke(col);
  strokeWeight(2);
  rect(cx, cy, 240, 240);

  // 3. 科技感邊角裝飾
  strokeWeight(5);
  let s = 30;
  // 左上
  line(cx - 120, cy - 120, cx - 120 + s, cy - 120);
  line(cx - 120, cy - 120, cx - 120, cy - 120 + s);
  // 右上
  line(cx + 120, cy - 120, cx + 120 - s, cy - 120);
  line(cx + 120, cy - 120, cx + 120, cy - 120 + s);
  // 左下
  line(cx - 120, cy + 120, cx - 120 + s, cy + 120);
  line(cx - 120, cy + 120, cx - 120, cy + 120 - s);
  // 右下
  line(cx + 120, cy + 120, cx + 120 - s, cy + 120);
  line(cx + 120, cy + 120, cx + 120, cy + 120 - s);

  // 4. 繪製手勢
  textAlign(CENTER, CENTER);
  textSize(130);
  noStroke();
  // 字體陰影
  fill(0, 100);
  text(emoji, cx + 5, cy + 5);
  fill(255);
  text(emoji, cx, cy);
  pop();
}

/**
 * 繪製像素風格閃電背景
 */
function drawLightning() {
  if (lightningTimer > 0 && frameCount % 2 === 0) {
    push();
    noStroke();
    fill(255, 255, 255, 220); // 白色閃電
    
    // 隨機產生 2 到 3 道閃電
    for (let b = 0; b < 2; b++) {
      let lx = random(width);
      let ly = 0;
      // 由上而下劈下
      while (ly < height) {
        let stepX = random(-40, 40);
        let stepY = random(20, 60);
        // 使用像素方塊組成閃電路徑
        rect(lx, ly, 15, stepY);
        lx += stepX;
        ly += stepY;
      }
    }
    pop();
  }
  if (lightningTimer > 0) lightningTimer--;
}

// 強化版 CRT 效果
function drawCRTEffect() {
  // 掃描線
  stroke(0, 70);
  strokeWeight(1.5);
  for (let i = 0; i < height; i += 6) {
    line(0, i, width, i);
  }
  // 暗角 (Vignette)
  let ctx = drawingContext;
  let grad = ctx.createRadialGradient(width/2, height/2, 100, width/2, height/2, width*0.7);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.4)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
}

// 像素風格文字 (取代霓虹)
function drawPixelText(txt, x, y, size, col, shadowCol) {
  push();
  textAlign(CENTER, CENTER);
  textSize(size);
  noStroke();
  if (shadowCol !== false) {
    fill(shadowCol || "#222");
    text(txt, x + 3, y + 3);
  }
  fill(col);
  text(txt, x, y);
  pop();
}

// 兼容舊調用，統一導向像素風格
function drawGlowText() { drawPixelText.apply(this, arguments); }
function drawModernText() { drawPixelText.apply(this, arguments); }

function drawKeypoints(hand) {
  let kp = hand.keypoints;

  // 繪製骨架線條 - 不同手指不同霓虹色
  const fingerColors = ['#ff4757', '#2ed573', '#1e90ff', '#ffa502', '#3742fa'];
  
  // 定義手指連接順序
  const joints = [
    [0, 1, 2, 3, 4],    // 拇指
    [0, 5, 6, 7, 8],    // 食指
    [0, 9, 10, 11, 12], // 中指
    [0, 13, 14, 15, 16],// 無名指
    [0, 17, 18, 19, 20],// 小指
  ];

  push();
  for (let j = 0; j < joints.length; j++) {
    let finger = joints[j];
    stroke(fingerColors[j]);
    strokeWeight(5);
    noFill();
    for (let i = 0; i < finger.length - 1; i++) {
      let pt1 = kp[finger[i]];
      let pt2 = kp[finger[i + 1]];
      line(pt1.x, pt1.y, pt2.x, pt2.y);
    }
  }

  // 繪製掌心連線
  stroke(200);
  strokeWeight(2);
  line(kp[5].x, kp[5].y, kp[9].x, kp[9].y);
  line(kp[9].x, kp[9].y, kp[13].x, kp[13].y);
  line(kp[13].x, kp[13].y, kp[17].x, kp[17].y);
  line(kp[17].x, kp[17].y, kp[0].x, kp[0].y);
  line(kp[0].x, kp[0].y, kp[5].x, kp[5].y);

  // 繪製關鍵點
  noStroke();
  fill(100); 
  for (let pt of kp) {
    ellipse(pt.x, pt.y, 6, 6);
  }
  pop();
}

function drawModernText(txt, x, y, size, col) {
  push();
  textAlign(CENTER, CENTER);
  textSize(size);
  noStroke();
  fill(col);
  text(txt, x, y);
  pop();
}

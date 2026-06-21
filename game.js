(function () {
  "use strict";

  var canvas = document.getElementById("gameCanvas");
  var ctx = canvas.getContext("2d");
  var timeValue = document.getElementById("timeValue");
  var scoreValue = document.getElementById("scoreValue");
  var finalScore = document.getElementById("finalScore");
  var startOverlay = document.getElementById("startOverlay");
  var endOverlay = document.getElementById("endOverlay");
  var startButton = document.getElementById("startButton");
  var restartButton = document.getElementById("restartButton");

  var MAZE_SIZE = 23;
  var FOV = Math.PI / 3;
  var MAX_RAY_DISTANCE = 24;
  var RAY_STEP = 0.035;
  var RAY_STRIDE = 2;
  var GAME_SECONDS = 60;
  var CHICKEN_COUNT = 10;
  var CATCH_RADIUS = 0.55;
  var MINIMAP_SIZE = 190;
  var MINIMAP_PADDING = 18;
  var WALL_TEXTURE_SIZE = 64;

  var maze = [];
  var chickens = [];
  var catchEffects = [];
  var pathCells = [];
  var depthBuffer = [];
  var wallTexture = null;
  var keys = {};
  var gameState = "start";
  var score = 0;
  var timeLeft = GAME_SECONDS;
  var lastFrameTime = 0;

  var player = {
    x: 1.5,
    y: 1.5,
    angle: 0,
    radius: 0.22,
    speed: 3.1,
    turnSpeed: 2.7
  };

  function resizeCanvas() {
    var scale = window.devicePixelRatio || 1;
    canvas.width = Math.floor(window.innerWidth * scale);
    canvas.height = Math.floor(window.innerHeight * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    depthBuffer = new Array(Math.ceil(window.innerWidth / RAY_STRIDE) + 2);
  }

  function createWallTexture() {
    var texture = document.createElement("canvas");
    var textureCtx = texture.getContext("2d");
    var brickWidth = 32;
    var brickHeight = 16;

    texture.width = WALL_TEXTURE_SIZE;
    texture.height = WALL_TEXTURE_SIZE;

    textureCtx.fillStyle = "#5f3b25";
    textureCtx.fillRect(0, 0, WALL_TEXTURE_SIZE, WALL_TEXTURE_SIZE);

    for (var y = 0; y < WALL_TEXTURE_SIZE; y += brickHeight) {
      var offset = Math.floor(y / brickHeight) % 2 === 0 ? 0 : brickWidth / 2;

      for (var x = -offset; x < WALL_TEXTURE_SIZE; x += brickWidth) {
        var shade = 102 + ((x + y * 3 + WALL_TEXTURE_SIZE) % 34);
        var red = shade;
        var green = Math.floor(shade * 0.62);
        var blue = Math.floor(shade * 0.38);

        textureCtx.fillStyle = "rgb(" + red + "," + green + "," + blue + ")";
        textureCtx.fillRect(x + 1, y + 1, brickWidth - 2, brickHeight - 2);

        textureCtx.fillStyle = "rgba(255, 255, 255, 0.08)";
        textureCtx.fillRect(x + 2, y + 2, brickWidth - 4, 2);

        textureCtx.fillStyle = "rgba(0, 0, 0, 0.16)";
        textureCtx.fillRect(x + 2, y + brickHeight - 3, brickWidth - 4, 2);
      }
    }

    textureCtx.strokeStyle = "rgba(48, 31, 20, 0.72)";
    textureCtx.lineWidth = 1;

    for (var gridY = 0; gridY <= WALL_TEXTURE_SIZE; gridY += brickHeight) {
      textureCtx.beginPath();
      textureCtx.moveTo(0, gridY + 0.5);
      textureCtx.lineTo(WALL_TEXTURE_SIZE, gridY + 0.5);
      textureCtx.stroke();
    }

    for (var rowY = 0; rowY < WALL_TEXTURE_SIZE; rowY += brickHeight) {
      var jointOffset = Math.floor(rowY / brickHeight) % 2 === 0 ? brickWidth : brickWidth / 2;

      for (var jointX = jointOffset; jointX < WALL_TEXTURE_SIZE; jointX += brickWidth) {
        textureCtx.beginPath();
        textureCtx.moveTo(jointX + 0.5, rowY + 0.5);
        textureCtx.lineTo(jointX + 0.5, rowY + brickHeight + 0.5);
        textureCtx.stroke();
      }
    }

    wallTexture = texture;
  }

  function shuffle(items) {
    for (var i = items.length - 1; i > 0; i -= 1) {
      var j = Math.floor(Math.random() * (i + 1));
      var temp = items[i];
      items[i] = items[j];
      items[j] = temp;
    }
    return items;
  }

  function generateMaze() {
    maze = [];
    pathCells = [];

    for (var y = 0; y < MAZE_SIZE; y += 1) {
      var row = [];
      for (var x = 0; x < MAZE_SIZE; x += 1) {
        row.push(1);
      }
      maze.push(row);
    }

    var stack = [{ x: 1, y: 1 }];
    maze[1][1] = 0;

    while (stack.length > 0) {
      var current = stack[stack.length - 1];
      var directions = shuffle([
        { x: 0, y: -1 },
        { x: 1, y: 0 },
        { x: 0, y: 1 },
        { x: -1, y: 0 }
      ]);
      var carved = false;

      for (var i = 0; i < directions.length; i += 1) {
        var direction = directions[i];
        var nextX = current.x + direction.x * 2;
        var nextY = current.y + direction.y * 2;

        if (nextX > 0 && nextX < MAZE_SIZE - 1 && nextY > 0 && nextY < MAZE_SIZE - 1 && maze[nextY][nextX] === 1) {
          maze[current.y + direction.y][current.x + direction.x] = 0;
          maze[nextY][nextX] = 0;
          stack.push({ x: nextX, y: nextY });
          carved = true;
          break;
        }
      }

      if (!carved) {
        stack.pop();
      }
    }

    openExtraWalls();
    widenPassages();
    collectPathCells();
  }

  function openExtraWalls() {
    var openings = Math.floor(MAZE_SIZE * MAZE_SIZE * 0.045);

    for (var i = 0; i < openings; i += 1) {
      var x = 1 + Math.floor(Math.random() * (MAZE_SIZE - 2));
      var y = 1 + Math.floor(Math.random() * (MAZE_SIZE - 2));

      if (maze[y][x] !== 1) {
        continue;
      }

      var horizontal = maze[y][x - 1] === 0 && maze[y][x + 1] === 0;
      var vertical = maze[y - 1][x] === 0 && maze[y + 1][x] === 0;

      if (horizontal || vertical) {
        maze[y][x] = 0;
      }
    }
  }

  function widenPassages() {
    var original = maze.map(function (row) {
      return row.slice();
    });
    var additions = [];

    for (var y = 1; y < MAZE_SIZE - 1; y += 1) {
      for (var x = 1; x < MAZE_SIZE - 1; x += 1) {
        if (original[y][x] !== 0) {
          continue;
        }

        var openLeft = original[y][x - 1] === 0;
        var openRight = original[y][x + 1] === 0;
        var openUp = original[y - 1][x] === 0;
        var openDown = original[y + 1][x] === 0;
        var horizontalOnly = (openLeft || openRight) && !openUp && !openDown;
        var verticalOnly = (openUp || openDown) && !openLeft && !openRight;

        if (horizontalOnly && y + 1 < MAZE_SIZE - 1 && original[y + 1][x] === 1) {
          additions.push({ x: x, y: y + 1 });
        }
        if (verticalOnly && x + 1 < MAZE_SIZE - 1 && original[y][x + 1] === 1) {
          additions.push({ x: x + 1, y: y });
        }
      }
    }

    for (var i = 0; i < additions.length; i += 1) {
      maze[additions[i].y][additions[i].x] = 0;
    }
  }

  function collectPathCells() {
    pathCells = [];

    for (var y = 1; y < MAZE_SIZE - 1; y += 1) {
      for (var x = 1; x < MAZE_SIZE - 1; x += 1) {
        if (maze[y][x] === 0) {
          pathCells.push({ x: x, y: y });
        }
      }
    }
  }

  function resetPlayer() {
    player.x = 1.5;
    player.y = 1.5;
    player.angle = 0;
  }

  function createChicken() {
    var position = randomOpenPosition(5);
    return {
      x: position.x,
      y: position.y,
      angle: Math.random() * Math.PI * 2,
      speed: 0.85 + Math.random() * 0.65,
      turnTimer: 0.2 + Math.random() * 1.3,
      radius: 0.16
    };
  }

  function spawnChickens() {
    chickens = [];
    for (var i = 0; i < CHICKEN_COUNT; i += 1) {
      chickens.push(createChicken());
    }
  }

  function respawnChicken(chicken) {
    var position = randomOpenPosition(5);
    chicken.x = position.x;
    chicken.y = position.y;
    chicken.angle = Math.random() * Math.PI * 2;
    chicken.speed = 0.85 + Math.random() * 0.65;
    chicken.turnTimer = 0.3 + Math.random() * 1.4;
  }

  function randomOpenPosition(minPlayerDistance) {
    var fallback = { x: 1.5, y: 1.5 };

    for (var attempt = 0; attempt < 300; attempt += 1) {
      var cell = pathCells[Math.floor(Math.random() * pathCells.length)];
      var x = cell.x + 0.5;
      var y = cell.y + 0.5;
      var playerDistance = distance(x, y, player.x, player.y);
      var farFromChickens = true;

      for (var i = 0; i < chickens.length; i += 1) {
        if (distance(x, y, chickens[i].x, chickens[i].y) < 1.1) {
          farFromChickens = false;
          break;
        }
      }

      if (playerDistance >= minPlayerDistance && farFromChickens) {
        return { x: x, y: y };
      }

      fallback = { x: x, y: y };
    }

    return fallback;
  }

  function initGame() {
    generateMaze();
    resetPlayer();
    score = 0;
    timeLeft = GAME_SECONDS;
    spawnChickens();
    updateHud();
  }

  function startGame() {
    initGame();
    gameState = "playing";
    startOverlay.classList.add("hidden");
    endOverlay.classList.add("hidden");
    lastFrameTime = performance.now();

    if (canvas.requestPointerLock) {
      canvas.requestPointerLock();
    }
  }

  function endGame() {
    gameState = "ended";
    finalScore.textContent = String(score);
    endOverlay.classList.remove("hidden");

    if (document.pointerLockElement === canvas && document.exitPointerLock) {
      document.exitPointerLock();
    }
  }

  function updateHud() {
    timeValue.textContent = Math.max(0, timeLeft).toFixed(1);
    scoreValue.textContent = String(score);
  }

  function update(dt) {
    timeLeft -= dt;
    if (timeLeft <= 0) {
      timeLeft = 0;
      updateHud();
      endGame();
      return;
    }

    updatePlayer(dt);
    updateChickens(dt);
    updateCatchEffects(dt);
    catchChickens();
    updateHud();
  }

  function updatePlayer(dt) {
    if (keys.ArrowLeft) {
      player.angle -= player.turnSpeed * dt;
    }
    if (keys.ArrowRight) {
      player.angle += player.turnSpeed * dt;
    }

    var forward = 0;
    var strafe = 0;

    if (keys.KeyW || keys.ArrowUp) {
      forward += 1;
    }
    if (keys.KeyS || keys.ArrowDown) {
      forward -= 1;
    }
    if (keys.KeyA) {
      strafe -= 1;
    }
    if (keys.KeyD) {
      strafe += 1;
    }

    if (forward === 0 && strafe === 0) {
      return;
    }

    var length = Math.hypot(forward, strafe);
    forward /= length;
    strafe /= length;

    var speed = player.speed * (keys.ShiftLeft || keys.ShiftRight ? 1.25 : 1);
    var moveX = (Math.cos(player.angle) * forward + Math.cos(player.angle + Math.PI / 2) * strafe) * speed * dt;
    var moveY = (Math.sin(player.angle) * forward + Math.sin(player.angle + Math.PI / 2) * strafe) * speed * dt;

    moveEntity(player, moveX, moveY, player.radius);
  }

  function updateChickens(dt) {
    for (var i = 0; i < chickens.length; i += 1) {
      var chicken = chickens[i];
      var playerDist = distance(chicken.x, chicken.y, player.x, player.y);

      chicken.turnTimer -= dt;
      if (chicken.turnTimer <= 0) {
        chicken.angle += (Math.random() - 0.5) * 1.5;
        chicken.turnTimer = 0.45 + Math.random() * 1.5;
      }

      var speed = chicken.speed;
      if (playerDist < 3.2) {
        chicken.angle = Math.atan2(chicken.y - player.y, chicken.x - player.x) + (Math.random() - 0.5) * 0.35;
        speed *= 1.25;
      }

      var moveX = Math.cos(chicken.angle) * speed * dt;
      var moveY = Math.sin(chicken.angle) * speed * dt;
      var beforeX = chicken.x;
      var beforeY = chicken.y;

      moveEntity(chicken, moveX, moveY, chicken.radius);

      if (Math.abs(chicken.x - beforeX) < Math.abs(moveX) * 0.35 && Math.abs(chicken.y - beforeY) < Math.abs(moveY) * 0.35) {
        chicken.angle = Math.random() * Math.PI * 2;
        chicken.turnTimer = 0.2 + Math.random() * 0.8;
      }
    }
  }

  function catchChickens() {
    for (var i = 0; i < chickens.length; i += 1) {
      if (distance(chickens[i].x, chickens[i].y, player.x, player.y) < CATCH_RADIUS) {
        score += 1;
        addCatchEffect();
        respawnChicken(chickens[i]);
      }
    }
  }

  function addCatchEffect() {
    catchEffects.push({
      age: 0,
      duration: 0.85,
      xOffset: (Math.random() - 0.5) * 70
    });
  }

  function updateCatchEffects(dt) {
    for (var i = catchEffects.length - 1; i >= 0; i -= 1) {
      catchEffects[i].age += dt;
      if (catchEffects[i].age >= catchEffects[i].duration) {
        catchEffects.splice(i, 1);
      }
    }
  }

  function moveEntity(entity, moveX, moveY, radius) {
    var nextX = entity.x + moveX;
    if (!circleHitsWall(nextX, entity.y, radius)) {
      entity.x = nextX;
    }

    var nextY = entity.y + moveY;
    if (!circleHitsWall(entity.x, nextY, radius)) {
      entity.y = nextY;
    }
  }

  function circleHitsWall(x, y, radius) {
    var minX = Math.floor(x - radius);
    var maxX = Math.floor(x + radius);
    var minY = Math.floor(y - radius);
    var maxY = Math.floor(y + radius);

    for (var gridY = minY; gridY <= maxY; gridY += 1) {
      for (var gridX = minX; gridX <= maxX; gridX += 1) {
        if (isWall(gridX, gridY)) {
          return true;
        }
      }
    }

    return false;
  }

  function isWall(x, y) {
    if (x < 0 || y < 0 || x >= MAZE_SIZE || y >= MAZE_SIZE) {
      return true;
    }
    return maze[y][x] === 1;
  }

  function render() {
    var width = window.innerWidth;
    var height = window.innerHeight;

    renderBackground(width, height);
    renderWalls(width, height);
    renderChickens(width, height);
    renderCatchEffects(width, height);
    renderCrosshair(width, height);
    renderMinimap(width, height);
  }

  function renderBackground(width, height) {
    var sky = ctx.createLinearGradient(0, 0, 0, height * 0.5);
    sky.addColorStop(0, "#1d3557");
    sky.addColorStop(1, "#6b8fb8");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height * 0.5);

    var ground = ctx.createLinearGradient(0, height * 0.5, 0, height);
    ground.addColorStop(0, "#38452a");
    ground.addColorStop(1, "#151b12");
    ctx.fillStyle = ground;
    ctx.fillRect(0, height * 0.5, width, height * 0.5);
  }

  function renderWalls(width, height) {
    var columns = Math.ceil(width / RAY_STRIDE);

    for (var column = 0; column < columns; column += 1) {
      var screenX = column * RAY_STRIDE;
      var rayRatio = screenX / width - 0.5;
      var rayAngle = player.angle + rayRatio * FOV;
      var hit = castRay(rayAngle);
      var correctedDistance = Math.max(0.0001, hit.distance * Math.cos(rayAngle - player.angle));
      var wallHeight = Math.min(height * 2, height / correctedDistance);
      var top = (height - wallHeight) / 2;
      var brightness = Math.max(0.18, 1 - correctedDistance / MAX_RAY_DISTANCE);
      var sideShade = hit.axis === "x" ? 0.82 : 1;

      depthBuffer[column] = correctedDistance;

      if (wallTexture) {
        drawTexturedWallColumn(screenX, top, wallHeight, hit.textureX, brightness, sideShade);
      } else {
        drawPlainWallColumn(screenX, top, wallHeight, brightness, sideShade);
      }

      ctx.fillStyle = "rgba(255, 255, 255, " + Math.max(0, 0.08 * brightness) + ")";
      ctx.fillRect(screenX, top, RAY_STRIDE + 1, 2);
    }
  }

  function drawPlainWallColumn(screenX, top, wallHeight, brightness, sideShade) {
    var shade = Math.floor(155 * brightness * sideShade);
    var green = Math.floor(125 * brightness * sideShade);
    var blue = Math.floor(85 * brightness * sideShade);

    ctx.fillStyle = "rgb(" + shade + "," + green + "," + blue + ")";
    ctx.fillRect(screenX, top, RAY_STRIDE + 1, wallHeight);
  }

  function drawTexturedWallColumn(screenX, top, wallHeight, textureX, brightness, sideShade) {
    var sourceX = Math.floor(textureX * wallTexture.width);
    var shadeAlpha = 1 - brightness * sideShade;

    sourceX = Math.max(0, Math.min(wallTexture.width - 1, sourceX));
    shadeAlpha = Math.max(0, Math.min(0.82, shadeAlpha));

    ctx.drawImage(
      wallTexture,
      sourceX,
      0,
      1,
      wallTexture.height,
      screenX,
      top,
      RAY_STRIDE + 1,
      wallHeight
    );

    ctx.fillStyle = "rgba(0, 0, 0, " + shadeAlpha + ")";
    ctx.fillRect(screenX, top, RAY_STRIDE + 1, wallHeight);
  }

  function castRay(angle) {
    var sin = Math.sin(angle);
    var cos = Math.cos(angle);
    var previousCellX = Math.floor(player.x);
    var previousCellY = Math.floor(player.y);

    for (var rayDistance = 0; rayDistance < MAX_RAY_DISTANCE; rayDistance += RAY_STEP) {
      var rayX = player.x + cos * rayDistance;
      var rayY = player.y + sin * rayDistance;
      var cellX = Math.floor(rayX);
      var cellY = Math.floor(rayY);

      if (isWall(cellX, cellY)) {
        var axis = cellX !== previousCellX ? "x" : "y";
        var textureX = axis === "x" ? rayY - Math.floor(rayY) : rayX - Math.floor(rayX);

        if ((axis === "x" && cos > 0) || (axis === "y" && sin < 0)) {
          textureX = 1 - textureX;
        }

        return {
          distance: rayDistance,
          axis: axis,
          textureX: textureX
        };
      }

      previousCellX = cellX;
      previousCellY = cellY;
    }

    return { distance: MAX_RAY_DISTANCE, axis: "y", textureX: 0 };
  }

  function renderChickens(width, height) {
    var visibleChickens = [];

    for (var i = 0; i < chickens.length; i += 1) {
      var chicken = chickens[i];
      var dx = chicken.x - player.x;
      var dy = chicken.y - player.y;
      var dist = Math.hypot(dx, dy);
      var relativeAngle = normalizeAngle(Math.atan2(dy, dx) - player.angle);

      if (Math.abs(relativeAngle) > FOV * 0.62 || dist < 0.05) {
        continue;
      }

      var screenX = width / 2 + Math.tan(relativeAngle) / Math.tan(FOV / 2) * width / 2;
      var column = Math.floor(screenX / RAY_STRIDE);
      var wallDistance = depthBuffer[column];

      if (wallDistance && dist > wallDistance + 0.15) {
        continue;
      }

      visibleChickens.push({ chicken: chicken, distance: dist, screenX: screenX });
    }

    visibleChickens.sort(function (a, b) {
      return b.distance - a.distance;
    });

    for (var j = 0; j < visibleChickens.length; j += 1) {
      drawChickenSprite(visibleChickens[j], height);
    }
  }

  function drawChickenSprite(visible, height) {
    var dist = Math.max(0.2, visible.distance);
    var spriteHeight = Math.min(height * 0.72, height / dist * 0.58);
    var spriteWidth = spriteHeight * 0.72;
    var groundY = height / 2 + spriteHeight * 0.55;
    var x = visible.screenX;
    var y = groundY - spriteHeight;

    ctx.save();
    ctx.translate(x, y);

    ctx.fillStyle = "rgba(0, 0, 0, 0.26)";
    ctx.beginPath();
    ctx.ellipse(0, spriteHeight * 0.97, spriteWidth * 0.32, spriteHeight * 0.08, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#ffd43b";
    ctx.strokeStyle = "#9a6b00";
    ctx.lineWidth = Math.max(1, spriteHeight * 0.018);

    ctx.beginPath();
    ctx.ellipse(0, spriteHeight * 0.62, spriteWidth * 0.36, spriteHeight * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(spriteWidth * 0.03, spriteHeight * 0.30, spriteWidth * 0.25, spriteHeight * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#2b1a00";
    ctx.beginPath();
    ctx.arc(spriteWidth * 0.10, spriteHeight * 0.27, Math.max(2, spriteHeight * 0.025), 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#ff8c00";
    ctx.beginPath();
    ctx.moveTo(spriteWidth * 0.23, spriteHeight * 0.34);
    ctx.lineTo(spriteWidth * 0.43, spriteHeight * 0.39);
    ctx.lineTo(spriteWidth * 0.22, spriteHeight * 0.44);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = "#ff9f1c";
    ctx.lineWidth = Math.max(2, spriteHeight * 0.025);
    drawLeg(-spriteWidth * 0.12, spriteHeight * 0.86, spriteHeight);
    drawLeg(spriteWidth * 0.10, spriteHeight * 0.86, spriteHeight);

    ctx.restore();
  }

  function drawLeg(x, y, spriteHeight) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - spriteHeight * 0.03, y + spriteHeight * 0.12);
    ctx.moveTo(x - spriteHeight * 0.03, y + spriteHeight * 0.12);
    ctx.lineTo(x - spriteHeight * 0.08, y + spriteHeight * 0.14);
    ctx.moveTo(x - spriteHeight * 0.03, y + spriteHeight * 0.12);
    ctx.lineTo(x + spriteHeight * 0.04, y + spriteHeight * 0.14);
    ctx.stroke();
  }

  function renderCatchEffects(width, height) {
    for (var i = 0; i < catchEffects.length; i += 1) {
      var effect = catchEffects[i];
      var progress = effect.age / effect.duration;
      var alpha = 1 - progress;
      var centerX = width / 2 + effect.xOffset;
      var centerY = height * 0.42 - progress * 70;
      var pulseRadius = 30 + progress * 90;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = "rgba(255, 209, 102, 0.85)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(width / 2, height / 2, pulseRadius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.font = "900 " + Math.round(34 + progress * 12) + "px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineWidth = 7;
      ctx.strokeStyle = "rgba(48, 25, 0, 0.8)";
      ctx.fillStyle = "#ffd43b";
      ctx.strokeText("+1 小鸡！", centerX, centerY);
      ctx.fillText("+1 小鸡！", centerX, centerY);
      ctx.restore();
    }
  }

  function renderCrosshair(width, height) {
    var x = width / 2;
    var y = height / 2;

    ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - 9, y);
    ctx.lineTo(x - 3, y);
    ctx.moveTo(x + 3, y);
    ctx.lineTo(x + 9, y);
    ctx.moveTo(x, y - 9);
    ctx.lineTo(x, y - 3);
    ctx.moveTo(x, y + 3);
    ctx.lineTo(x, y + 9);
    ctx.stroke();
  }

  function renderMinimap(width, height) {
    var size = Math.min(MINIMAP_SIZE, width * 0.32, height * 0.32);
    var padding = MINIMAP_PADDING;
    var x = width - size - padding;
    var y = height - size - padding - 22;
    var cellSize = size / MAZE_SIZE;

    ctx.save();
    ctx.globalAlpha = 0.96;
    ctx.fillStyle = "rgba(6, 10, 20, 0.78)";
    roundRect(x - 8, y - 8, size + 16, size + 16, 16);
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.24)";
    ctx.lineWidth = 1;
    ctx.stroke();

    for (var gridY = 0; gridY < MAZE_SIZE; gridY += 1) {
      for (var gridX = 0; gridX < MAZE_SIZE; gridX += 1) {
        ctx.fillStyle = maze[gridY][gridX] === 1 ? "#263247" : "#d7c9a0";
        ctx.fillRect(x + gridX * cellSize, y + gridY * cellSize, Math.ceil(cellSize), Math.ceil(cellSize));
      }
    }

    for (var i = 0; i < chickens.length; i += 1) {
      drawMinimapDot(x + chickens[i].x * cellSize, y + chickens[i].y * cellSize, Math.max(3, cellSize * 0.42), "#ffd43b", "#4a2f00");
    }

    drawPlayerOnMinimap(x + player.x * cellSize, y + player.y * cellSize, Math.max(5, cellSize * 0.62));

    ctx.fillStyle = "rgba(255, 255, 255, 0.82)";
    ctx.font = "12px sans-serif";
    ctx.textAlign = "right";
    ctx.fillText("地图", x + size, y + size + 18);
    ctx.restore();
  }

  function drawMinimapDot(x, y, radius, fill, stroke) {
    ctx.fillStyle = fill;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  function drawPlayerOnMinimap(x, y, radius) {
    var noseX = x + Math.cos(player.angle) * radius * 1.7;
    var noseY = y + Math.sin(player.angle) * radius * 1.7;
    var leftX = x + Math.cos(player.angle + 2.45) * radius;
    var leftY = y + Math.sin(player.angle + 2.45) * radius;
    var rightX = x + Math.cos(player.angle - 2.45) * radius;
    var rightY = y + Math.sin(player.angle - 2.45) * radius;

    ctx.fillStyle = "#4cc9f0";
    ctx.strokeStyle = "#071827";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(noseX, noseY);
    ctx.lineTo(leftX, leftY);
    ctx.lineTo(rightX, rightY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  function roundRect(x, y, width, height, radius) {
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + width - radius, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
    ctx.lineTo(x + width, y + height - radius);
    ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
    ctx.lineTo(x + radius, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  function normalizeAngle(angle) {
    while (angle > Math.PI) {
      angle -= Math.PI * 2;
    }
    while (angle < -Math.PI) {
      angle += Math.PI * 2;
    }
    return angle;
  }

  function distance(x1, y1, x2, y2) {
    return Math.hypot(x1 - x2, y1 - y2);
  }

  function loop(now) {
    if (!lastFrameTime) {
      lastFrameTime = now;
    }

    var dt = Math.min(0.05, (now - lastFrameTime) / 1000);
    lastFrameTime = now;

    if (gameState === "playing") {
      update(dt);
    }

    render();
    requestAnimationFrame(loop);
  }

  window.addEventListener("resize", resizeCanvas);

  window.addEventListener("keydown", function (event) {
    keys[event.code] = true;

    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].indexOf(event.code) !== -1) {
      event.preventDefault();
    }
  });

  window.addEventListener("keyup", function (event) {
    keys[event.code] = false;
  });

  document.addEventListener("mousemove", function (event) {
    if (gameState === "playing" && document.pointerLockElement === canvas) {
      player.angle += event.movementX * 0.0014;
    }
  });

  canvas.addEventListener("click", function () {
    if (gameState === "playing" && canvas.requestPointerLock && document.pointerLockElement !== canvas) {
      canvas.requestPointerLock();
    }
  });

  startButton.addEventListener("click", startGame);
  restartButton.addEventListener("click", startGame);

  resizeCanvas();
  createWallTexture();
  generateMaze();
  resetPlayer();
  spawnChickens();
  updateHud();
  requestAnimationFrame(loop);
}());

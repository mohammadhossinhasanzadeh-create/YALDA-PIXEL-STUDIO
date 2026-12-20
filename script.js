const canvas = document.getElementById("art");
const ctx = canvas.getContext("2d", { willReadFrequently: true });

const preview = document.getElementById("preview");
const previewCtx = preview.getContext("2d");

const colorPicker = document.getElementById("colorPicker");
const brushSize = document.getElementById("brushSize");

let tool = "pen";
let drawing = false;
let startPoint = null;
let snapshot = null;

let frames = [];
let currentFrame = 0;

let history = [];
let historyIndex = -1;

let animationTimer = null;

const MAX_HISTORY = 40;


// -------------------------
// Canvas helpers
// -------------------------

function getPosition(event) {
    const rect = canvas.getBoundingClientRect();

    return {
        x: Math.floor((event.clientX - rect.left) * canvas.width / rect.width),
        y: Math.floor((event.clientY - rect.top) * canvas.height / rect.height)
    };
}

function inside(x, y) {
    return x >= 0 && y >= 0 &&
           x < canvas.width && y < canvas.height;
}

function drawGrid() {
    if (!document.getElementById("showGrid").checked) return;

    const step = Math.max(1, Math.floor(Math.max(canvas.width, canvas.height) / 32));

    ctx.save();

    ctx.strokeStyle = "rgba(120,120,120,0.25)";
    ctx.lineWidth = 0.5;

    for (let x = 0; x <= canvas.width; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, canvas.height);
        ctx.stroke();
    }

    for (let y = 0; y <= canvas.height; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(canvas.width, y);
        ctx.stroke();
    }

    ctx.restore();
}

function updatePreview() {
    preview.width = canvas.width;
    preview.height = canvas.height;

    previewCtx.clearRect(0, 0, preview.width, preview.height);
    previewCtx.drawImage(canvas, 0, 0);
}

function render() {
    updatePreview();
    drawFrames();
    updateInfo();
}

function updateInfo() {
    document.getElementById("canvasInfo").textContent =
        `${canvas.width} × ${canvas.height}`;
}


// -------------------------
// History
// -------------------------

function saveHistory() {
    if (historyIndex < history.length - 1) {
        history = history.slice(0, historyIndex + 1);
    }

    history.push(canvas.toDataURL());

    if (history.length > MAX_HISTORY) {
        history.shift();
    }

    historyIndex = history.length - 1;
}

function restoreHistory(index) {
    if (index < 0 || index >= history.length) return;

    const img = new Image();

    img.onload = () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
        render();
        updateCurrentFrame();
    };

    img.src = history[index];
}

document.getElementById("undo").addEventListener("click", () => {
    if (historyIndex > 0) {
        historyIndex--;
        restoreHistory(historyIndex);
    }
});

document.getElementById("redo").addEventListener("click", () => {
    if (historyIndex < history.length - 1) {
        historyIndex++;
        restoreHistory(historyIndex);
    }
});


// -------------------------
// Tools
// -------------------------

document.querySelectorAll(".tool").forEach(button => {

    button.addEventListener("click", () => {

        document.querySelectorAll(".tool").forEach(b => {
            b.classList.remove("active");
        });

        button.classList.add("active");

        tool = button.dataset.tool;

    });

});


function paintPixel(x, y) {
    const size = Number(brushSize.value);

    ctx.fillStyle = tool === "eraser" ? "#ffffff" : colorPicker.value;

    ctx.fillRect(
        x - Math.floor(size / 2),
        y - Math.floor(size / 2),
        size,
        size
    );
}


function drawShape(x1, y1, x2, y2) {

    ctx.strokeStyle = colorPicker.value;
    ctx.lineWidth = Number(brushSize.value);
    ctx.lineCap = "square";

    ctx.beginPath();

    if (tool === "line") {

        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);

    }

    if (tool === "rect") {

        ctx.rect(
            x1,
            y1,
            x2 - x1,
            y2 - y1
        );

    }

    if (tool === "ellipse") {

        const rx = Math.abs(x2 - x1) / 2;
        const ry = Math.abs(y2 - y1) / 2;

        ctx.ellipse(
            (x1 + x2) / 2,
            (y1 + y2) / 2,
            Math.max(1, rx),
            Math.max(1, ry),
            0,
            0,
            Math.PI * 2
        );

    }

    ctx.stroke();
}


// -------------------------
// Flood fill
// -------------------------

function floodFill(startX, startY, fillColor) {

    if (!inside(startX, startY)) return;

    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = image.data;

    const width = canvas.width;

    const startIndex = (startY * width + startX) * 4;

    const target = [
        data[startIndex],
        data[startIndex + 1],
        data[startIndex + 2],
        data[startIndex + 3]
    ];

    const color = hexToRGBA(fillColor);

    if (target.every((v, i) => v === color[i])) return;

    const stack = [[startX, startY]];

    function matches(x, y) {

        if (!inside(x, y)) return false;

        const index = (y * width + x) * 4;

        return (
            data[index] === target[0] &&
            data[index + 1] === target[1] &&
            data[index + 2] === target[2] &&
            data[index + 3] === target[3]
        );
    }

    while (stack.length) {

        const [x, y] = stack.pop();

        if (!matches(x, y)) continue;

        const index = (y * width + x) * 4;

        data[index] = color[0];
        data[index + 1] = color[1];
        data[index + 2] = color[2];
        data[index + 3] = 255;

        stack.push(
            [x + 1, y],
            [x - 1, y],
            [x, y + 1],
            [x, y - 1]
        );

    }

    ctx.putImageData(image, 0, 0);
}


function hexToRGBA(hex) {

    const value = hex.replace("#", "");

    return [
        parseInt(value.substring(0, 2), 16),
        parseInt(value.substring(2, 4), 16),
        parseInt(value.substring(4, 6), 16),
        255
    ];
}


// -------------------------
// Drawing events
// -------------------------

canvas.addEventListener("pointerdown", event => {

    event.preventDefault();

    const pos = getPosition(event);

    if (!inside(pos.x, pos.y)) return;

    if (tool === "picker") {

        const pixel = ctx.getImageData(pos.x, pos.y, 1, 1).data;

        colorPicker.value =
            "#" +
            [pixel[0], pixel[1], pixel[2]]
                .map(v => v.toString(16).padStart(2, "0"))
                .join("");

        return;
    }

    if (tool === "fill") {

        saveHistory();

        floodFill(pos.x, pos.y, colorPicker.value);

        render();
        updateCurrentFrame();

        return;
    }

    if (tool === "text") {

        const text = prompt("متن موردنظر را وارد کن:");

        if (text) {

            saveHistory();

            ctx.fillStyle = colorPicker.value;
            ctx.font = `${Math.max(8, Number(brushSize.value) * 8)}px Arial`;
            ctx.direction = "rtl";

            ctx.fillText(text, pos.x, pos.y);

            render();
            updateCurrentFrame();

        }

        return;
    }

    drawing = true;

    startPoint = pos;

    snapshot = ctx.getImageData(
        0,
        0,
        canvas.width,
        canvas.height
    );

    saveHistory();

    if (tool === "pen" || tool === "eraser") {

        paintPixel(pos.x, pos.y);

    }

    canvas.setPointerCapture(event.pointerId);

});


canvas.addEventListener("pointermove", event => {

    if (!drawing) return;

    const pos = getPosition(event);

    if (!inside(pos.x, pos.y)) return;

    if (tool === "pen" || tool === "eraser") {

        paintPixel(pos.x, pos.y);

    }

    if (tool === "line" || tool === "rect" || tool === "ellipse") {

        ctx.putImageData(snapshot, 0, 0);

        drawShape(
            startPoint.x,
            startPoint.y,
            pos.x,
            pos.y
        );

    }

    updatePreview();

});


function finishDrawing(event) {

    if (!drawing) return;

    drawing = false;

    const pos = getPosition(event);

    if (
        tool === "line" ||
        tool === "rect" ||
        tool === "ellipse"
    ) {

        ctx.putImageData(snapshot, 0, 0);

        drawShape(
            startPoint.x,
            startPoint.y,
            pos.x,
            pos.y
        );

    }

    render();

    updateCurrentFrame();

}

canvas.addEventListener("pointerup", finishDrawing);
canvas.addEventListener("pointercancel", finishDrawing);


// -------------------------
// Brush controls
// -------------------------

brushSize.addEventListener("input", () => {

    document.getElementById("brushValue").textContent =
        brushSize.value;

});


document.querySelectorAll("[data-color]").forEach(button => {

    button.addEventListener("click", () => {

        colorPicker.value = button.dataset.color;

    });

});


// -------------------------
// Canvas size
// -------------------------

document.getElementById("resizeCanvas").addEventListener("click", () => {

    const width = Number(document.getElementById("canvasWidth").value);
    const height = Number(document.getElementById("canvasHeight").value);

    if (
        !Number.isInteger(width) ||
        !Number.isInteger(height) ||
        width < 8 ||
        height < 8 ||
        width > 512 ||
        height > 512
    ) {

        alert("اندازه باید بین 8 تا 512 باشد.");

        return;

    }

    const old = document.createElement("canvas");

    old.width = canvas.width;
    old.height = canvas.height;

    old.getContext("2d").drawImage(canvas, 0, 0);

    canvas.width = width;
    canvas.height = height;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);

    ctx.drawImage(old, 0, 0, width, height);

    document.getElementById("canvasWidth").value = width;
    document.getElementById("canvasHeight").value = height;

    history = [];
    historyIndex = -1;

    saveHistory();

    updateCurrentFrame();
    render();

});


document.getElementById("showGrid").addEventListener("change", () => {

    render();

});


// -------------------------
// Clear canvas
// -------------------------

document.getElementById("clearCanvas").addEventListener("click", () => {

    if (!confirm("تمام نقاشی این فریم پاک شود؟")) return;

    saveHistory();

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    updateCurrentFrame();
    render();

});


// -------------------------
// Frames
// -------------------------

function updateCurrentFrame() {

    if (!frames[currentFrame]) return;

    frames[currentFrame] = canvas.toDataURL();

}


function drawFrames() {

    const container = document.getElementById("frames");

    container.innerHTML = "";

    frames.forEach((frame, index) => {

        const box = document.createElement("button");

        box.className =
            "frame" + (index === currentFrame ? " active" : "");

        const mini = document.createElement("canvas");

        mini.width = 128;
        mini.height = 64;

        const miniCtx = mini.getContext("2d");

        const img = new Image();

        img.onload = () => {
            miniCtx.drawImage(img, 0, 0, 128, 64);
        };

        img.src = frame;

        box.appendChild(mini);

        box.addEventListener("click", () => {

            selectFrame(index);

        });

        container.appendChild(box);

    });

}


function selectFrame(index) {

    if (index < 0 || index >= frames.length) return;

    updateCurrentFrame();

    currentFrame = index;

    const img = new Image();

    img.onload = () => {

        canvas.width = img.width;
        canvas.height = img.height;

        ctx.drawImage(img, 0, 0);

        history = [];
        historyIndex = -1;

        saveHistory();

        document.getElementById("canvasWidth").value = canvas.width;
        document.getElementById("canvasHeight").value = canvas.height;

        render();

    };

    img.src = frames[index];

}


document.getElementById("addFrame").addEventListener("click", () => {

    updateCurrentFrame();

    frames.push(canvas.toDataURL());

    selectFrame(frames.length - 1);

});


document.getElementById("deleteFrame").addEventListener("click", () => {

    if (frames.length <= 1) {

        alert("حداقل یک فریم باید وجود داشته باشد.");

        return;

    }

    frames.splice(currentFrame, 1);

    currentFrame = Math.max(0, currentFrame - 1);

    selectFrame(currentFrame);

});


// -------------------------
// Animation
// -------------------------

document.getElementById("playAnimation").addEventListener("click", () => {

    stopAnimation();

    updateCurrentFrame();

    const fps = Math.max(
        1,
        Math.min(30, Number(document.getElementById("fps").value) || 6)
    );

    let index = currentFrame;

    animationTimer = setInterval(() => {

        index = (index + 1) % frames.length;

        const img = new Image();

        img.onload = () => {

            canvas.width = img.width;
            canvas.height = img.height;

            ctx.drawImage(img, 0, 0);

            updatePreview();

        };

        img.src = frames[index];

    }, 1000 / fps);

});


function stopAnimation() {

    if (animationTimer !== null) {

        clearInterval(animationTimer);

        animationTimer = null;

        selectFrame(currentFrame);

    }

}

document.getElementById("stopAnimation").addEventListener("click", stopAnimation);


// -------------------------
// Import image and video
// -------------------------

document.getElementById("importMedia").addEventListener("change", async event => {

    const file = event.target.files[0];

    if (!file) return;

    if (file.type.startsWith("image/")) {

        const img = new Image();

        img.onload = () => {

            saveHistory();

            ctx.clearRect(0, 0, canvas.width, canvas.height);

            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            const scale = Math.min(
                canvas.width / img.width,
                canvas.height / img.height
            );

            const width = img.width * scale;
            const height = img.height * scale;

            const x = (canvas.width - width) / 2;
            const y = (canvas.height - height) / 2;

            ctx.drawImage(img, x, y, width, height);

            updateCurrentFrame();
            render();

            URL.revokeObjectURL(img.src);

        };

        img.src = URL.createObjectURL(file);

    }

    else if (file.type.startsWith("video/")) {

        const video = document.createElement("video");

        video.src = URL.createObjectURL(file);
        video.muted = true;
        video.playsInline = true;

        video.addEventListener("loadeddata", () => {

            video.currentTime = 0;

        });

        video.addEventListener("seeked", () => {

            saveHistory();

            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, canvas.width, canvas.height);

            const scale = Math.min(
                canvas.width / video.videoWidth,
                canvas.height / video.videoHeight
            );

            const width = video.videoWidth * scale;
            const height = video.videoHeight * scale;

            ctx.drawImage(
                video,
                (canvas.width - width) / 2,
                (canvas.height - height) / 2,
                width,
                height
            );

            updateCurrentFrame();
            render();

            URL.revokeObjectURL(video.src);

        }, { once: true });

    }

    event.target.value = "";

});


// -------------------------
// Export PNG
// -------------------------

document.getElementById("exportPNG").addEventListener("click", () => {

    const link = document.createElement("a");

    link.download = "yalda-pixel-art.png";
    link.href = canvas.toDataURL("image/png");

    link.click();

});


// -------------------------
// Save project JSON
// -------------------------

document.getElementById("saveProject").addEventListener("click", () => {

    updateCurrentFrame();

    const project = {

        name: "YALDA PIXEL STUDIO",

        width: canvas.width,
        height: canvas.height,

        currentFrame: currentFrame,

        fps: Number(document.getElementById("fps").value),

        frames: frames

    };

    const blob = new Blob(
        [JSON.stringify(project, null, 2)],
        { type: "application/json" }
    );

    const link = document.createElement("a");

    link.href = URL.createObjectURL(blob);
    link.download = "yalda-project.json";

    link.click();

    URL.revokeObjectURL(link.href);

});


// -------------------------
// Load project JSON
// -------------------------

document.getElementById("loadProject").addEventListener("click", () => {

    document.getElementById("projectFile").click();

});


document.getElementById("projectFile").addEventListener("change", event => {

    const file = event.target.files[0];

    if (!file) return;

    const reader = new FileReader();

    reader.onload = () => {

        try {

            const project = JSON.parse(reader.result);

            if (
                !Array.isArray(project.frames) ||
                project.frames.length === 0
            ) {

                throw new Error("Invalid project");

            }

            stopAnimation();

            frames = project.frames;

            currentFrame = Math.min(
                project.currentFrame || 0,
                frames.length - 1
            );

            document.getElementById("fps").value =
                project.fps || 6;

            selectFrame(currentFrame);

        }

        catch {

            alert("فایل پروژه معتبر نیست.");

        }

    };

    reader.readAsText(file);

    event.target.value = "";

});


// -------------------------
// Local autosave
// -------------------------

function autoSave() {

    try {

        updateCurrentFrame();

        const project = {

            frames: frames,
            currentFrame: currentFrame,

            width: canvas.width,
            height: canvas.height

        };

        localStorage.setItem(
            "yaldaPixelStudio",
            JSON.stringify(project)
        );

    }

    catch (error) {

        console.warn("Autosave failed:", error);

    }

}


function loadAutoSave() {

    try {

        const saved = localStorage.getItem("yaldaPixelStudio");

        if (!saved) return false;

        const project = JSON.parse(saved);

        if (
            !Array.isArray(project.frames) ||
            project.frames.length === 0
        ) {

            return false;

        }

        frames = project.frames;

        currentFrame = Math.min(
            project.currentFrame || 0,
            frames.length - 1
        );

        return true;

    }

    catch {

        return false;

    }

}


setInterval(autoSave, 5000);


// -------------------------
// Initialize
// -------------------------

function initialize() {

    const loaded = loadAutoSave();

    if (loaded) {

        selectFrame(currentFrame);

    } else {

        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        frames = [canvas.toDataURL()];

        saveHistory();

        render();

    }

}

initialize();

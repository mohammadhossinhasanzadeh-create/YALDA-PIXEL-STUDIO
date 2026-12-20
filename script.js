"use strict";

const $ = id => document.getElementById(id);

const canvas = $("art");
const ctx = canvas.getContext("2d", {
    willReadFrequently: true
});

const preview = $("preview");
const previewCtx = preview.getContext("2d");

let tool = "pen";
let drawing = false;
let start = null;
let before = null;

let history = [];
let future = [];

let frames = [];
let selected = -1;

let animationTimer = null;
let videoURL = null;

let backgroundColor = "#000000";
let gridEnabled = false;


// -------------------------
// Status
// -------------------------

function status(message) {
    $("status").textContent = message;
}


// -------------------------
// Background
// -------------------------

function fillBackground() {
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
}

$("applyBg").onclick = () => {
    backgroundColor = $("background").value;

    commit();
    fillBackground();

    renderAll();
    status("پس‌زمینه تغییر کرد");
};


// -------------------------
// Canvas and preview
// -------------------------

function updateResolution() {
    $("resolution").textContent =
        `${canvas.width} × ${canvas.height}`;
}

function updatePreview() {
    preview.width = canvas.width;
    preview.height = canvas.height;

    previewCtx.clearRect(
        0, 0, preview.width, preview.height
    );

    const mode = $("pixelMode").value;

    if (mode === "mono") {
        previewCtx.filter = "grayscale(1) contrast(100)";
    } else if (mode === "gray") {
        previewCtx.filter = "grayscale(1)";
    } else {
        previewCtx.filter = "none";
    }

    previewCtx.drawImage(canvas, 0, 0);
    previewCtx.filter = "none";
}

function renderAll() {
    updateResolution();
    updatePreview();
    renderFrames();
}

$("applyMode").onclick = () => {
    updatePreview();
    status("حالت نمایشگر اعمال شد");
};


// -------------------------
// History
// -------------------------

function snapshot() {
    return ctx.getImageData(
        0, 0, canvas.width, canvas.height
    );
}

function commit() {
    history.push(snapshot());

    if (history.length > 40) {
        history.shift();
    }

    future = [];
}

function undo() {
    if (history.length <= 1) return;

    future.push(history.pop());

    ctx.putImageData(
        history[history.length - 1], 0, 0
    );

    renderAll();
    updateCurrentFrame();
}

function redo() {
    if (!future.length) return;

    const image = future.pop();

    history.push(image);
    ctx.putImageData(image, 0, 0);

    renderAll();
    updateCurrentFrame();
}

$("undo").onclick = undo;
$("redo").onclick = redo;


// -------------------------
// Tool selection
// -------------------------

$("tools").onclick = event => {
    const button = event.target.closest("[data-tool]");

    if (!button) return;

    tool = button.dataset.tool;

    document.querySelectorAll("[data-tool]").forEach(b => {
        b.classList.toggle("active", b === button);
    });

    status("ابزار انتخاب شد: " + button.textContent);
};


// -------------------------
// Brush
// -------------------------

$("size").oninput = () => {
    $("sizeValue").textContent = $("size").value;
};

function setBrushStyle() {
    ctx.strokeStyle =
        tool === "eraser" ? backgroundColor : $("color").value;

    ctx.fillStyle =
        tool === "eraser" ? backgroundColor : $("color").value;

    ctx.lineWidth = Number($("size").value);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
}


// -------------------------
// Coordinates
// -------------------------

function getPoint(event) {
    const rect = canvas.getBoundingClientRect();

    return {
        x: Math.max(0, Math.min(
            canvas.width - 1,
            Math.floor(
                (event.clientX - rect.left) *
                canvas.width / rect.width
            )
        )),

        y: Math.max(0, Math.min(
            canvas.height - 1,
            Math.floor(
                (event.clientY - rect.top) *
                canvas.height / rect.height
            )
        ))
    };
}


// -------------------------
// Drawing shapes
// -------------------------

function drawShape(a, b) {
    ctx.beginPath();
    setBrushStyle();

    if (tool === "line") {
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
    }

    else if (tool === "rect") {
        ctx.rect(
            a.x,
            a.y,
            b.x - a.x,
            b.y - a.y
        );
    }

    else if (tool === "ellipse") {
        ctx.ellipse(
            (a.x + b.x) / 2,
            (a.y + b.y) / 2,
            Math.max(0.5, Math.abs(b.x - a.x) / 2),
            Math.max(0.5, Math.abs(b.y - a.y) / 2),
            0,
            0,
            Math.PI * 2
        );
    }

    else if (tool === "triangle") {
        ctx.moveTo((a.x + b.x) / 2, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.lineTo(a.x, b.y);
        ctx.closePath();
    }

    ctx.stroke();
}


// -------------------------
// Flood fill
// -------------------------

function floodFill(x, y) {
    const image = snapshot();
    const data = image.data;

    const w = canvas.width;
    const h = canvas.height;

    const startIndex = (y * w + x) * 4;

    const target = [
        data[startIndex],
        data[startIndex + 1],
        data[startIndex + 2],
        data[startIndex + 3]
    ];

    const hex = $("color").value;

    const color = [
        parseInt(hex.slice(1, 3), 16),
        parseInt(hex.slice(3, 5), 16),
        parseInt(hex.slice(5, 7), 16),
        255
    ];

    if (target.every((v, i) => v === color[i])) return;

    const visited = new Uint8Array(w * h);
    const stack = [[x, y]];

    while (stack.length) {
        const [px, py] = stack.pop();

        if (px < 0 || py < 0 || px >= w || py >= h) {
            continue;
        }

        const p = py * w + px;

        if (visited[p]) continue;

        const i = p * 4;

        if (
            data[i] !== target[0] ||
            data[i + 1] !== target[1] ||
            data[i + 2] !== target[2] ||
            data[i + 3] !== target[3]
        ) {
            continue;
        }

        visited[p] = 1;

        data[i] = color[0];
        data[i + 1] = color[1];
        data[i + 2] = color[2];
        data[i + 3] = 255;

        stack.push(
            [px + 1, py],
            [px - 1, py],
            [px, py + 1],
            [px, py - 1]
        );
    }

    ctx.putImageData(image, 0, 0);
}


// -------------------------
// Text
// -------------------------

function addText(x = null, y = null) {
    const text = prompt("متن فارسی یا انگلیسی را وارد کن:");

    if (!text) return;

    const px = x === null
        ? Number(prompt("موقعیت X", "2")) || 0
        : x;

    const py = y === null
        ? Number(prompt("موقعیت Y", "2")) || 0
        : y;

    const size = Math.max(
        5,
        Number(prompt("اندازه متن", "12")) || 12
    );

    commit();

    ctx.save();

    ctx.fillStyle = $("color").value;
    ctx.font = `${size}px Tahoma, Arial`;
    ctx.textBaseline = "top";
    ctx.direction = "rtl";

    ctx.fillText(text, px, py);

    ctx.restore();

    renderAll();
    updateCurrentFrame();

    status("متن اضافه شد");
}

$("addText").onclick = () => addText();


// -------------------------
// Pointer drawing
// -------------------------

canvas.addEventListener("pointerdown", event => {
    event.preventDefault();

    const p = getPoint(event);

    if (tool === "picker") {
        const pixel = ctx.getImageData(
            p.x, p.y, 1, 1
        ).data;

        $("color").value =
            "#" + [pixel[0], pixel[1], pixel[2]]
                .map(v => v.toString(16).padStart(2, "0"))
                .join("");

        return;
    }

    if (tool === "text") {
        addText(p.x, p.y);
        return;
    }

    if (tool === "fill") {
        commit();
        floodFill(p.x, p.y);
        renderAll();
        updateCurrentFrame();
        return;
    }

    drawing = true;
    start = p;

    before = snapshot();

    commit();

    canvas.setPointerCapture(event.pointerId);

    if (tool === "pen" || tool === "eraser") {
        setBrushStyle();

        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + 0.01, p.y + 0.01);
        ctx.stroke();
    }
});


canvas.addEventListener("pointermove", event => {
    if (!drawing) return;

    event.preventDefault();

    const p = getPoint(event);

    if (tool === "pen" || tool === "eraser") {
        setBrushStyle();

        ctx.lineTo(p.x, p.y);
        ctx.stroke();
    }

    else {
        ctx.putImageData(before, 0, 0);
        drawShape(start, p);
    }

    updatePreview();
});


function finishDrawing(event) {
    if (!drawing) return;

    const p = getPoint(event);

    if (tool !== "pen" && tool !== "eraser") {
        ctx.putImageData(before, 0, 0);
        drawShape(start, p);
    }

    drawing = false;
    before = null;

    renderAll();
    updateCurrentFrame();
}

canvas.addEventListener("pointerup", finishDrawing);

canvas.addEventListener("pointercancel", () => {
    if (drawing && before) {
        ctx.putImageData(before, 0, 0);
    }

    drawing = false;
    before = null;

    renderAll();
});


// -------------------------
// Resize
// -------------------------

$("resize").onclick = () => {
    const w = Number($("width").value);
    const h = Number($("height").value);

    if (
        !Number.isInteger(w) ||
        !Number.isInteger(h) ||
        w < 8 || h < 8 ||
        w > 512 || h > 512
    ) {
        alert("اندازه باید بین 8 تا 512 باشد.");
        return;
    }

    const old = document.createElement("canvas");
    old.width = canvas.width;
    old.height = canvas.height;

    old.getContext("2d").drawImage(canvas, 0, 0);

    canvas.width = w;
    canvas.height = h;

    fillBackground();
    ctx.drawImage(old, 0, 0, w, h);

    history = [];
    future = [];
    commit();

    frames = [];
    selected = -1;

    updateCurrentFrame();
    renderAll();

    status("اندازه بوم تغییر کرد");
};


// -------------------------
// Clear canvas
// -------------------------

$("clear").onclick = () => {
    if (!confirm("بوم پاک شود؟")) return;

    commit();
    fillBackground();

    renderAll();
    updateCurrentFrame();
};


// -------------------------
// Grid
// -------------------------

$("grid").onchange = event => {
    gridEnabled = event.target.checked;

    $("canvasArea").classList.toggle(
        "no-grid",
        !gridEnabled
    );
};


// -------------------------
// PNG export
// -------------------------

$("exportPNG").onclick = () => {
    const link = document.createElement("a");

    link.download = "yalda-pixel.png";
    link.href = canvas.toDataURL("image/png");

    link.click();
};


// -------------------------
// Image import
// -------------------------

$("openImage").onclick = () => {
    $("imageFile").click();
};

$("imageFile").onchange = event => {
    const file = event.target.files[0];

    if (!file) return;

    const img = new Image();

    img.onload = () => {
        commit();

        fillBackground();

        const scale = Math.min(
            canvas.width / img.width,
            canvas.height / img.height
        );

        const w = img.width * scale;
        const h = img.height * scale;

        ctx.drawImage(
            img,
            (canvas.width - w) / 2,
            (canvas.height - h) / 2,
            w,
            h
        );

        URL.revokeObjectURL(img.src);

        renderAll();
        updateCurrentFrame();

        status("عکس وارد شد");
    };

    img.src = URL.createObjectURL(file);

    event.target.value = "";
};


// -------------------------
// Video import
// -------------------------

$("openVideo").onclick = () => {
    $("videoFile").click();
};

$("videoFile").onchange = event => {
    const file = event.target.files[0];

    if (!file) return;

    const video = $("video");

    if (videoURL) {
        URL.revokeObjectURL(videoURL);
    }

    videoURL = URL.createObjectURL(file);

    video.src = videoURL;
    video.hidden = false;
    video.load();
};

$("capture").onclick = () => {
    const video = $("video");

    if (!video.videoWidth) {
        status("ابتدا یک ویدیو انتخاب کن");
        return;
    }

    commit();
    fillBackground();

    const scale = Math.min(
        canvas.width / video.videoWidth,
        canvas.height / video.videoHeight
    );

    const w = video.videoWidth * scale;
    const h = video.videoHeight * scale;

    ctx.drawImage(
        video,
        (canvas.width - w) / 2,
        (canvas.height - h) / 2,
        w,
        h
    );

    renderAll();
    updateCurrentFrame();

    status("فریم ویدیو ثبت شد");
};


// -------------------------
// Frames
// -------------------------

function saveFrame() {
    const f = document.createElement("canvas");

    f.width = canvas.width;
    f.height = canvas.height;

    f.getContext("2d").drawImage(canvas, 0, 0);

    return f;
}

function updateCurrentFrame() {
    if (selected < 0 || !frames[selected]) return;

    frames[selected] = saveFrame();
}

function renderFrames() {
    const box = $("frames");

    box.replaceChildren();

    frames.forEach((frame, index) => {
        const button = document.createElement("button");

        button.className =
            "frame" + (index === selected ? " selected" : "");

        const mini = document.createElement("canvas");

        mini.width = frame.width;
        mini.height = frame.height;

        mini.getContext("2d").drawImage(frame, 0, 0);

        button.appendChild(mini);

        button.onclick = () => selectFrame(index);

        box.appendChild(button);
    });
}

function selectFrame(index) {
    stopAnimation();

    if (index < 0 || index >= frames.length) return;

    updateCurrentFrame();

    selected = index;

    const frame = frames[index];

    canvas.width = frame.width;
    canvas.height = frame.height;

    ctx.drawImage(frame, 0, 0);

    $("width").value = canvas.width;
    $("height").value = canvas.height;

    history = [];
    future = [];
    commit();

    renderAll();
}

$("addFrame").onclick = () => {
    updateCurrentFrame();

    frames.push(saveFrame());

    selected = frames.length - 1;

    renderFrames();

    status("فریم جدید ثبت شد");
};

$("deleteFrame").onclick = () => {
    if (selected < 0) {
        status("فریمی انتخاب نشده است");
        return;
    }

    if (frames.length <= 1) {
        status("حداقل یک فریم لازم است");
        return;
    }

    frames.splice(selected, 1);

    selected = Math.min(selected, frames.length - 1);

    selectFrame(selected);

    status("فریم حذف شد");
};


// -------------------------
// Animation playback
// -------------------------

function stopAnimation() {
    if (animationTimer !== null) {
        clearInterval(animationTimer);
        animationTimer = null;
    }
}

$("play").onclick = () => {
    if (!frames.length) {
        status("ابتدا فریم ثبت کن");
        return;
    }

    updateCurrentFrame();
    stopAnimation();

    let index = selected >= 0 ? selected : 0;

    const fps = Math.max(
        1,
        Math.min(30, Number($("fps").value) || 6)
    );

    function showNextFrame() {
        const frame = frames[index];

        canvas.width = frame.width;
        canvas.height = frame.height;

        ctx.drawImage(frame, 0, 0);

        updatePreview();

        index = (index + 1) % frames.length;
    }

    showNextFrame();

    animationTimer = setInterval(
        showNextFrame,
        1000 / fps
    );

    status("انیمیشن در حال پخش است");
};

$("stop").onclick = () => {
    stopAnimation();

    if (selected >= 0) {
        selectFrame(selected);
    }

    status("انیمیشن متوقف شد");
};


// -------------------------
// Project export
// -------------------------

function downloadFile(filename, content, type) {
    const blob = new Blob(
        [content],
        { type }
    );

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");

    link.href = url;
    link.download = filename;

    link.click();

    setTimeout(() => URL.revokeObjectURL(url), 1500);
}

$("saveProject").onclick = () => {
    updateCurrentFrame();

    const project = {
        app: "YALDA PIXEL STUDIO",
        version: 2,
        width: canvas.width,
        height: canvas.height,
        background: backgroundColor,
        selected: selected,
        current: canvas.toDataURL(),
        frames: frames.map(frame => frame.toDataURL())
    };

    downloadFile(
        "yalda-project.json",
        JSON.stringify(project, null, 2),
        "application/json"
    );

    status("پروژه ذخیره شد");
};


// -------------------------
// Project import
// -------------------------

$("openProject").onclick = () => {
    $("projectFile").click();
};

$("projectFile").onchange = event => {
    const file = event.target.files[0];

    if (!file) return;

    const reader = new FileReader();

    reader.onload = () => {
        try {
            const project = JSON.parse(reader.result);

            if (!Array.isArray(project.frames) ||
                project.frames.length === 0) {
                throw new Error("Invalid project");
            }

            stopAnimation();

            backgroundColor = project.background || "#000000";
            $("background").value = backgroundColor;

            frames = [];

            let loaded = 0;

            project.frames.forEach((data, index) => {
                const img = new Image();

                img.onload = () => {
                    const frame = document.createElement("canvas");

                    frame.width = img.width;
                    frame.height = img.height;

                    frame.getContext("2d").drawImage(img, 0, 0);

                    frames[index] = frame;
                    loaded++;

                    if (loaded === project.frames.length) {
                        selected = Math.min(
                            project.selected || 0,
                            frames.length - 1
                        );

                        selectFrame(selected);

                        status("پروژه باز شد");
                    }
                };

                img.onerror = () => {
                    status("خطا در خواندن فریم پروژه");
                };

                img.src = data;
            });
        }

        catch {
            alert("فایل پروژه معتبر نیست.");
        }
    };

    reader.readAsText(file);

    event.target.value = "";
};


// -------------------------
// Pixel data export
// -------------------------

$("exportData").onclick = () => {
    updateCurrentFrame();

    const image = ctx.getImageData(
        0, 0, canvas.width, canvas.height
    );

    const mode = $("pixelMode").value;

    const pixels = [];

    for (let y = 0; y < canvas.height; y++) {
        const row = [];

        for (let x = 0; x < canvas.width; x++) {
            const i = (y * canvas.width + x) * 4;

            const r = image.data[i];
            const g = image.data[i + 1];
            const b = image.data[i + 2];

            const gray = Math.round(
                0.299 * r + 0.587 * g + 0.114 * b
            );

            if (mode === "mono") {
                row.push(gray < 128 ? 1 : 0);
            }

            else if (mode === "gray") {
                row.push(gray);
            }

            else {
                row.push([r, g, b]);
            }
        }

        pixels.push(row);
    }

    const output = {
        app: "YALDA PIXEL STUDIO",
        format: "YALDA_PIXEL_DATA_V2",
        width: canvas.width,
        height: canvas.height,
        mode: mode,
        pixels: pixels
    };

    downloadFile(
        "yalda-pixel-data.json",
        JSON.stringify(output),
        "application/json"
    );

    status("داده پیکسلی صادر شد");
};


// -------------------------
// LCD text tools
// -------------------------

function updateLCDText() {
    const size = $("lcdSize").value;
    const rows = size === "16x2" ? 2 : 4;
    const columns = size === "16x2" ? 16 : 20;

    const values = [
        $("lcdLine1").value,
        $("lcdLine2").value,
        $("lcdLine3").value,
        $("lcdLine4").value
    ];

    let output = "";

    for (let i = 0; i < rows; i++) {
        output += values[i].slice(0, columns);

        if (i < rows - 1) {
            output += "\n";
        }
    }

    $("lcdTextPreview").textContent = output;
}

[
    "lcdSize",
    "lcdLine1",
    "lcdLine2",
    "lcdLine3",
    "lcdLine4"
].forEach(id => {
    $(id).addEventListener("input", updateLCDText);
});

$("exportLCD").onclick = () => {
    const size = $("lcdSize").value;

    const columns = size === "16x2" ? 16 : 20;
    const rows = size === "16x2" ? 2 : 4;

    const lines = [
        $("lcdLine1").value,
        $("lcdLine2").value,
        $("lcdLine3").value,
        $("lcdLine4").value
    ].slice(0, rows).map(line => line.slice(0, columns));

    const output = {
        app: "YALDA PIXEL STUDIO",
        format: "YALDA_I2C_LCD_TEXT",
        columns: columns,
        rows: rows,
        lines: lines
    };

    downloadFile(
        "yalda-lcd-text.json",
        JSON.stringify(output, null, 2),
        "application/json"
    );

    status("متن LCD صادر شد");
};


// -------------------------
// Initialization
// -------------------------

function initialize() {
    backgroundColor = "#000000";

    $("background").value = backgroundColor;

    fillBackground();

    history = [];
    future = [];

    commit();

    frames = [saveFrame()];
    selected = 0;

    updateLCDText();
    renderAll();

    status("YALDA PIXEL STUDIO آماده است");
}

initialize();

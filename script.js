"use strict";

const $ = id => document.getElementById(id);

const canvas = $("canvas");
const ctx = canvas.getContext("2d", { willReadFrequently: true });

const preview = $("preview");
const previewCtx = preview.getContext("2d");

let width = 128;
let height = 64;
let background = "#000000";
let color = "#ffffff";
let brushSize = 2;
let currentTool = "pen";
let showGrid = true;

let drawing = false;
let startPoint = null;
let lastPoint = null;
let savedDrawing = null;
let frames = [];
let selectedFrame = 0;
let animationTimer = null;

let history = [];
let historyIndex = -1;

let serialPort = null;
let serialWriter = null;

const MAX_HISTORY = 40;

function setStatus(message) {
    $("status").textContent = "وضعیت: " + message;
}

function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");

    a.href = url;
    a.download = filename;
    a.click();

    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getPoint(event) {
    const rect = canvas.getBoundingClientRect();

    const x = Math.floor(
        (event.clientX - rect.left) / rect.width * width
    );

    const y = Math.floor(
        (event.clientY - rect.top) / rect.height * height
    );

    return {
        x: Math.max(0, Math.min(width - 1, x)),
        y: Math.max(0, Math.min(height - 1, y))
    };
}

function getImageData() {
    return ctx.getImageData(0, 0, width, height);
}

function setImageData(data) {
    ctx.putImageData(data, 0, 0);
    updatePreview();
}

function saveHistory() {
    const image = getImageData();

    history = history.slice(0, historyIndex + 1);
    history.push(image);

    if (history.length > MAX_HISTORY) {
        history.shift();
    }

    historyIndex = history.length - 1;
}

function undo() {
    if (historyIndex <= 0) return;

    historyIndex--;
    setImageData(history[historyIndex]);
    setStatus("بازگشت انجام شد");
}

function redo() {
    if (historyIndex >= history.length - 1) return;

    historyIndex++;
    setImageData(history[historyIndex]);
    setStatus("انجام دوباره");
}

function updatePreview() {
    preview.width = width;
    preview.height = height;

    previewCtx.clearRect(0, 0, width, height);
    previewCtx.drawImage(canvas, 0, 0);

    $("resolutionText").textContent =
        `${width} × ${height} Preview`;
}

function render() {
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
    updatePreview();
}

function updateCoordinates(point) {
    $("coordinates").textContent =
        `X: ${point.x} | Y: ${point.y}`;
}

function setTool(tool) {
    currentTool = tool;

    document.querySelectorAll(".tool").forEach(button => {
        button.classList.toggle(
            "active",
            button.dataset.tool === tool
        );
    });

    setStatus("ابزار انتخاب شد: " + tool);
}

function drawDot(point, selectedColor) {
    ctx.fillStyle = selectedColor;
    ctx.fillRect(
        point.x - Math.floor(brushSize / 2),
        point.y - Math.floor(brushSize / 2),
        brushSize,
        brushSize
    );
}

function drawLine(a, b, selectedColor) {
    ctx.strokeStyle = selectedColor;
    ctx.lineWidth = brushSize;
    ctx.lineCap = "round";

    ctx.beginPath();
    ctx.moveTo(a.x + 0.5, a.y + 0.5);
    ctx.lineTo(b.x + 0.5, b.y + 0.5);
    ctx.stroke();
}

function drawShape(tool, a, b) {
    const x = Math.min(a.x, b.x);
    const y = Math.min(a.y, b.y);
    const w = Math.abs(b.x - a.x);
    const h = Math.abs(b.y - a.y);

    ctx.strokeStyle = color;
    ctx.lineWidth = brushSize;

    if (tool === "line") {
        drawLine(a, b, color);
    }

    if (tool === "rect") {
        ctx.strokeRect(x, y, w, h);
    }

    if (tool === "ellipse") {
        ctx.beginPath();

        ctx.ellipse(
            x + w / 2,
            y + h / 2,
            Math.max(0.5, w / 2),
            Math.max(0.5, h / 2),
            0, 0, Math.PI * 2
        );

        ctx.stroke();
    }

    if (tool === "triangle") {
        ctx.beginPath();
        ctx.moveTo(x + w / 2, y);
        ctx.lineTo(x + w, y + h);
        ctx.lineTo(x, y + h);
        ctx.closePath();
        ctx.stroke();
    }
}

function floodFill(startX, startY, fillColor) {
    const image = getImageData();
    const data = image.data;

    const startIndex = (startY * width + startX) * 4;

    const target = [
        data[startIndex],
        data[startIndex + 1],
        data[startIndex + 2],
        data[startIndex + 3]
    ];

    const parsed = fillColor.match(/\w\w/g).map(v =>
        parseInt(v, 16)
    );

    if (
        target[0] === parsed[0] &&
        target[1] === parsed[1] &&
        target[2] === parsed[2] &&
        target[3] === 255
    ) return;

    const stack = [[startX, startY]];
    const visited = new Uint8Array(width * height);

    while (stack.length) {
        const [x, y] = stack.pop();

        if (x < 0 || y < 0 || x >= width || y >= height) {
            continue;
        }

        const pixel = y * width + x;

        if (visited[pixel]) continue;
        visited[pixel] = 1;

        const index = pixel * 4;

        if (
            data[index] !== target[0] ||
            data[index + 1] !== target[1] ||
            data[index + 2] !== target[2] ||
            data[index + 3] !== target[3]
        ) continue;

        data[index] = parsed[0];
        data[index + 1] = parsed[1];
        data[index + 2] = parsed[2];
        data[index + 3] = 255;

        stack.push(
            [x + 1, y],
            [x - 1, y],
            [x, y + 1],
            [x, y - 1]
        );
    }

    setImageData(image);
}

function beginDrawing(event) {
    if (event.button !== undefined && event.button !== 0) return;

    event.preventDefault();

    const point = getPoint(event);
    updateCoordinates(point);

    if (currentTool === "text") {
        const text = prompt("متن مورد نظر را وارد کنید:");
        if (!text) return;

        saveHistory();

        ctx.fillStyle = color;
        ctx.font = `${Math.max(8, brushSize * 6)}px Tahoma`;
        ctx.textBaseline = "top";
        ctx.direction = "rtl";
        ctx.fillText(text, point.x, point.y);

        updatePreview();
        return;
    }

    if (currentTool === "picker") {
        const pixel = ctx.getImageData(
            point.x, point.y, 1, 1
        ).data;

        color = "#" + [pixel[0], pixel[1], pixel[2]]
            .map(v => v.toString(16).padStart(2, "0"))
            .join("");

        $("brushColor").value = color;
        return;
    }

    if (currentTool === "fill") {
        saveHistory();
        floodFill(point.x, point.y, color);
        return;
    }

    saveHistory();

    drawing = true;
    startPoint = point;
    lastPoint = point;

    savedDrawing = getImageData();

    if (currentTool === "pen" || currentTool === "eraser") {
        drawDot(
            point,
            currentTool === "eraser" ? background : color
        );
    }

    canvas.setPointerCapture?.(event.pointerId);
    updatePreview();
}

function moveDrawing(event) {
    const point = getPoint(event);

    updateCoordinates(point);

    if (!drawing) return;

    if (currentTool === "pen" || currentTool === "eraser") {
        drawLine(
            lastPoint,
            point,
            currentTool === "eraser" ? background : color
        );

        lastPoint = point;
        updatePreview();
        return;
    }

    if (
        ["line", "rect", "ellipse", "triangle"].includes(currentTool)
    ) {
        setImageData(savedDrawing);
        drawShape(currentTool, startPoint, point);
        updatePreview();
    }
}

function endDrawing() {
    if (!drawing) return;

    drawing = false;
    updatePreview();
}

canvas.addEventListener("pointerdown", beginDrawing);
canvas.addEventListener("pointermove", moveDrawing);
canvas.addEventListener("pointerup", endDrawing);
canvas.addEventListener("pointercancel", endDrawing);
canvas.addEventListener("pointerleave", endDrawing);

$("tools").addEventListener("click", event => {
    const button = event.target.closest("[data-tool]");
    if (button) setTool(button.dataset.tool);
});

$("brushSize").addEventListener("input", event => {
    brushSize = Number(event.target.value);
    $("sizeValue").textContent = brushSize;
});

$("brushColor").addEventListener("input", event => {
    color = event.target.value;
});

$("backgroundColor").addEventListener("input", event => {
    background = event.target.value;
});

$("applyBackground").addEventListener("click", () => {
    saveHistory();
    render();
    setStatus("پس‌زمینه تغییر کرد");
});

$("clearCanvas").addEventListener("click", () => {
    if (!confirm("تمام نقاشی پاک شود؟")) return;

    saveHistory();
    render();
    setStatus("صفحه پاک شد");
});

$("undo").addEventListener("click", undo);
$("redo").addEventListener("click", redo);

$("toggleGrid").addEventListener("click", () => {
    showGrid = !showGrid;
    canvas.classList.toggle("grid-hidden", !showGrid);
    setStatus(showGrid ? "شبکه فعال شد" : "شبکه مخفی شد");
});

function resizeDrawing(newWidth, newHeight) {
    newWidth = Math.max(8, Math.min(512, newWidth));
    newHeight = Math.max(8, Math.min(512, newHeight));

    const oldCanvas = document.createElement("canvas");
    oldCanvas.width = width;
    oldCanvas.height = height;

    oldCanvas.getContext("2d").drawImage(canvas, 0, 0);

    width = newWidth;
    height = newHeight;

    canvas.width = width;
    canvas.height = height;

    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);

    ctx.drawImage(oldCanvas, 0, 0, width, height);

    history = [];
    historyIndex = -1;
    saveHistory();

    updatePreview();
    renderFrames();
}

$("resizeCanvas").addEventListener("click", () => {
    const newWidth = Number($("canvasWidth").value);
    const newHeight = Number($("canvasHeight").value);

    if (
        !Number.isFinite(newWidth) ||
        !Number.isFinite(newHeight) ||
        newWidth < 8 ||
        newHeight < 8 ||
        newWidth > 512 ||
        newHeight > 512
    ) {
        alert("اندازه بوم باید بین 8 تا 512 باشد.");
        return;
    }

    if (!confirm("اندازه بوم تغییر کند؟")) return;

    resizeDrawing(newWidth, newHeight);
    setStatus("اندازه بوم تغییر کرد");
});

function importImage(file, asFrame = false) {
    if (!file) return;

    const url = URL.createObjectURL(file);
    const image = new Image();

    image.onload = () => {
        if (asFrame) {
            const temp = document.createElement("canvas");
            temp.width = width;
            temp.height = height;

            const tempCtx = temp.getContext("2d");

            tempCtx.fillStyle = background;
            tempCtx.fillRect(0, 0, width, height);

            tempCtx.drawImage(image, 0, 0, width, height);

            frames.push(
                tempCtx.getImageData(0, 0, width, height)
            );

            selectedFrame = frames.length - 1;
            selectFrame(selectedFrame);
        } else {
            saveHistory();

            ctx.drawImage(image, 0, 0, width, height);
            updatePreview();
        }

        URL.revokeObjectURL(url);
        setStatus("تصویر وارد شد");
    };

    image.onerror = () => {
        URL.revokeObjectURL(url);
        alert("خواندن تصویر ناموفق بود.");
    };

    image.src = url;
}

$("imageFile").addEventListener("change", event => {
    importImage(event.target.files[0], false);
    event.target.value = "";
});

$("gifFile").addEventListener("change", event => {
    const file = event.target.files[0];

    if (!file) return;

    importGif(file);
    event.target.value = "";
});

async function importGif(file) {
    const url = URL.createObjectURL(file);
    const image = new Image();

    image.onload = async () => {
        stopAnimation();

        const temp = document.createElement("canvas");
        temp.width = width;
        temp.height = height;

        const tempCtx = temp.getContext("2d");

        const duration = 1000;
        const interval = 100;
        const count = Math.max(1, Math.min(30, duration / interval));

        let captured = 0;

        const capture = () => {
            tempCtx.fillStyle = background;
            tempCtx.fillRect(0, 0, width, height);

            tempCtx.drawImage(image, 0, 0, width, height);

            frames.push(
                tempCtx.getImageData(0, 0, width, height)
            );

            captured++;

            if (captured >= count) {
                clearInterval(timer);

                selectedFrame = frames.length - 1;
                selectFrame(selectedFrame);

                URL.revokeObjectURL(url);
                setStatus("فریم‌های GIF دریافت شدند");
            }
        };

        capture();

        const timer = setInterval(capture, interval);
    };

    image.onerror = () => {
        URL.revokeObjectURL(url);
        alert("فایل GIF قابل خواندن نیست.");
    };

    image.src = url;
}

$("grayscale").addEventListener("click", () => {
    saveHistory();

    const image = getImageData();
    const data = image.data;

    for (let i = 0; i < data.length; i += 4) {
        const gray = Math.round(
            data[i] * 0.299 +
            data[i + 1] * 0.587 +
            data[i + 2] * 0.114
        );

        const mono = gray >= 128 ? 255 : 0;

        data[i] = mono;
        data[i + 1] = mono;
        data[i + 2] = mono;
    }

    setImageData(image);
    setStatus("تصویر سیاه و سفید شد");
});

$("exportPNG").addEventListener("click", () => {
    canvas.toBlob(blob => {
        if (blob) downloadBlob(blob, "YALDA-PIXEL.png");
    }, "image/png");
});

function getProjectData() {
    return {
        name: "YALDA PIXEL STUDIO",
        width,
        height,
        background,
        image: canvas.toDataURL("image/png"),

        frames: frames.map(frame => {
            const temp = document.createElement("canvas");

            temp.width = width;
            temp.height = height;

            temp.getContext("2d").putImageData(frame, 0, 0);

            return temp.toDataURL("image/png");
        }),

        selectedFrame,
        fps: Number($("fps").value)
    };
}

function saveProjectFile() {
    const data = getProjectData();

    const blob = new Blob(
        [JSON.stringify(data, null, 2)],
        { type: "application/json" }
    );

    downloadBlob(blob, "YALDA-PROJECT.json");
}

$("saveProject").addEventListener("click", () => {
    saveProjectFile();

    try {
        const projects = JSON.parse(
            localStorage.getItem("yaldaProjects") || "[]"
        );

        projects.push({
            date: new Date().toLocaleString("fa-IR"),
            data: getProjectData()
        });

        localStorage.setItem(
            "yaldaProjects",
            JSON.stringify(projects.slice(-10))
        );

        renderProjects();
    } catch (error) {
        console.warn("Local project storage unavailable:", error);
    }

    setStatus("پروژه ذخیره شد");
});

$("openProject").addEventListener("click", () => {
    $("projectFile").click();
});

$("projectFile").addEventListener("change", event => {
    const file = event.target.files[0];

    if (!file) return;

    const reader = new FileReader();

    reader.onload = () => {
        try {
            const data = JSON.parse(reader.result);
            loadProject(data);
        } catch {
            alert("فایل پروژه معتبر نیست.");
        }
    };

    reader.readAsText(file);
    event.target.value = "";
});

function loadImageFromURL(url) {
    return new Promise((resolve, reject) => {
        const image = new Image();

        image.onload = () => resolve(image);
        image.onerror = reject;
        image.src = url;
    });
}

async function loadProject(data) {
    if (
        !data ||
        !Number.isInteger(data.width) ||
        !Number.isInteger(data.height) ||
        data.width < 8 ||
        data.height < 8 ||
        data.width > 512 ||
        data.height > 512 ||
        !data.image
    ) {
        alert("اطلاعات پروژه صحیح نیست.");
        return;
    }

    stopAnimation();

    width = data.width;
    height = data.height;
    background = data.background || "#000000";

    $("canvasWidth").value = width;
    $("canvasHeight").value = height;
    $("backgroundColor").value = background;

    canvas.width = width;
    canvas.height = height;

    const image = await loadImageFromURL(data.image);

    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(image, 0, 0, width, height);

    frames = [];

    for (const frameURL of (data.frames || [])) {
        const frameImage = await loadImageFromURL(frameURL);

        const temp = document.createElement("canvas");

        temp.width = width;
        temp.height = height;

        const tempCtx = temp.getContext("2d");

        tempCtx.drawImage(frameImage, 0, 0, width, height);

        frames.push(
            tempCtx.getImageData(0, 0, width, height)
        );
    }

    selectedFrame = 0;

    $("fps").value = data.fps || 5;

    history = [];
    historyIndex = -1;
    saveHistory();

    updatePreview();
    renderFrames();

    setStatus("پروژه باز شد");
}

function renderProjects() {
    const container = $("projectsList");
    container.innerHTML = "";

    try {
        const projects = JSON.parse(
            localStorage.getItem("yaldaProjects") || "[]"
        );

        if (!projects.length) {
            container.textContent = "هنوز پروژه‌ای ذخیره نشده است.";
            return;
        }

        projects.slice().reverse().forEach((project, index) => {
            const button = document.createElement("button");

            button.className = "full";
            button.textContent = "پروژه " + (projects.length - index);

            button.addEventListener("click", () => {
                loadProject(project.data);
            });

            container.appendChild(button);
        });
    } catch {
        container.textContent = "کتابخانه در دسترس نیست.";
    }
}

function addFrame() {
    stopAnimation();

    frames.push(getImageData());
    selectedFrame = frames.length - 1;

    renderFrames();
    setStatus("فریم جدید ساخته شد");
}

function selectFrame(index) {
    if (index < 0 || index >= frames.length) return;

    stopAnimation();

    selectedFrame = index;
    setImageData(frames[index]);
    renderFrames();
}

function renderFrames() {
    const container = $("framesList");
    container.innerHTML = "";

    frames.forEach((frame, index) => {
        const item = document.createElement("div");
        item.className = "frame-item";

        if (index === selectedFrame) {
            item.classList.add("active");
        }

        const thumb = document.createElement("canvas");

        thumb.width = width;
        thumb.height = height;

        thumb.getContext("2d").putImageData(frame, 0, 0);

        const label = document.createElement("small");
        label.textContent = "فریم " + (index + 1);

        item.append(thumb, label);

        item.addEventListener("click", () => {
            selectFrame(index);
        });

        container.appendChild(item);
    });

    $("frameStatus").textContent = frames.length
        ? `${frames.length} فریم ثبت شده است.`
        : "هنوز فریمی ثبت نشده است.";
}

function updateCurrentFrame() {
    if (frames.length && selectedFrame < frames.length) {
        frames[selectedFrame] = getImageData();
        renderFrames();
    }
}

function playAnimation() {
    if (frames.length < 2) {
        alert("برای پخش انیمیشن حداقل دو فریم لازم است.");
        return;
    }

    stopAnimation();

    let index = 0;

    const fps = Math.max(
        1,
        Math.min(30, Number($("fps").value) || 5)
    );

    animationTimer = setInterval(() => {
        selectedFrame = index;

        setImageData(frames[index]);
        renderFrames();

        index = (index + 1) % frames.length;
    }, 1000 / fps);
}

function stopAnimation() {
    if (animationTimer !== null) {
        clearInterval(animationTimer);
        animationTimer = null;
    }
}

$("addFrame").addEventListener("click", addFrame);
$("playAnimation").addEventListener("click", playAnimation);

$("stopAnimation").addEventListener("click", () => {
    stopAnimation();
    setStatus("انیمیشن متوقف شد");
});

$("exportJSON").addEventListener("click", () => {
    const pixels = ctx.getImageData(0, 0, width, height);

    const data = {
        width,
        height,
        format: "RGBA",
        pixels: Array.from(pixels.data)
    };

    const blob = new Blob(
        [JSON.stringify(data)],
        { type: "application/json" }
    );

    downloadBlob(blob, "YALDA-PIXELS.json");
});

/* اتصال به Raspberry Pi Pico */

async function connectPico() {
    if (!("serial" in navigator)) {
        alert(
            "مرورگر شما Web Serial را پشتیبانی نمی‌کند. از Chrome یا Edge به‌روز استفاده کنید."
        );
        return;
    }

    try {
        serialPort = await navigator.serial.requestPort();

        await serialPort.open({
            baudRate: 115200
        });

        serialWriter = serialPort.writable.getWriter();

        $("picoStatus").classList.add("connected");

        $("picoStatus").innerHTML =
            '<span class="dot"></span> Pico متصل است';

        $("connectPico").disabled = true;
        $("sendPico").disabled = false;
        $("disconnectPico").disabled = false;

        setStatus("Pico متصل شد");
    } catch (error) {
        console.error(error);
        alert("اتصال برقرار نشد: " + error.message);
    }
}

/* تبدیل تصویر به فرمت OLED MONO_VLSB و ارسال به Pico */

async function sendToPico() {
    if (!serialWriter) {
        alert("ابتدا برد را متصل کنید.");
        return;
    }

    if (width !== 128 || height !== 64) {
        alert("اندازه بوم برای نمایشگر باید دقیقاً 128×64 باشد.");
        return;
    }

    try {
        const image = ctx.getImageData(0, 0, 128, 64);
        const data = image.data;

        const bitmap = new Uint8Array(1024);

        for (let y = 0; y < 64; y++) {
            for (let x = 0; x < 128; x++) {
                const pixelIndex = (y * 128 + x) * 4;

                const red = data[pixelIndex];
                const green = data[pixelIndex + 1];
                const blue = data[pixelIndex + 2];
                const alpha = data[pixelIndex + 3];

                const gray =
                    red * 0.299 +
                    green * 0.587 +
                    blue * 0.114;

                if (gray >= 128 && alpha > 0) {
                    const byteIndex =
                        x + Math.floor(y / 8) * 128;

                    bitmap[byteIndex] |= 1 << (y % 8);
                }
            }
        }

        let hexData = "";

        for (const byte of bitmap) {
            hexData += byte.toString(16).padStart(2, "0");
        }

        const message = "FRAME:" + hexData + "\n";
        const encoder = new TextEncoder();

        await serialWriter.write(
            encoder.encode(message)
        );

        setStatus("طرح با موفقیت به Pico ارسال شد");

    } catch (error) {
        console.error(error);
        alert("ارسال اطلاعات ناموفق بود: " + error.message);
    }
}

async function disconnectPico() {
    try {
        if (serialWriter) {
            serialWriter.releaseLock();
            serialWriter = null;
        }

        if (serialPort) {
            await serialPort.close();
            serialPort = null;
        }
    } catch (error) {
        console.error(error);
    }

    $("picoStatus").classList.remove("connected");

    $("picoStatus").innerHTML =
        '<span class="dot"></span> Pico متصل نیست';

    $("connectPico").disabled = false;
    $("sendPico").disabled = true;
    $("disconnectPico").disabled = true;

    setStatus("اتصال قطع شد");
}

$("connectPico").addEventListener("click", connectPico);
$("sendPico").addEventListener("click", sendToPico);
$("disconnectPico").addEventListener("click", disconnectPico);

window.addEventListener("beforeunload", () => {
    stopAnimation();

    if (serialWriter) {
        serialWriter.releaseLock();
    }
});

function initialize() {
    canvas.width = width;
    canvas.height = height;

    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);

    saveHistory();
    updatePreview();
    renderProjects();
    renderFrames();

    $("canvasWidth").value = width;
    $("canvasHeight").value = height;

    setStatus("آماده طراحی");
}

initialize();

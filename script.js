const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

const preview = document.getElementById("preview");
const pctx = preview.getContext("2d");

const brushSize = document.getElementById("brushSize");
const brushColor = document.getElementById("brushColor");

let currentTool = "pen";

let drawing = false;

let startX = 0;
let startY = 0;

let history = [];
let historyIndex = -1;

let gifUrl = null;

let projects = JSON.parse(
    localStorage.getItem("yaldaProjects") || "[]"
);


// تنظیم اولیه

function initialize() {

    ctx.fillStyle = "#000000";

    ctx.fillRect(0, 0, canvas.width, canvas.height);

    updatePreview();

    saveHistory();

    renderProjects();

}

initialize();


// تاریخچه نقاشی

function saveHistory() {

    if (historyIndex < history.length - 1) {
        history = history.slice(0, historyIndex + 1);
    }

    history.push(canvas.toDataURL());

    if (history.length > 30) {
        history.shift();
    }

    historyIndex = history.length - 1;

}


function restoreHistory(index) {

    if (index < 0 || index >= history.length) return;

    const img = new Image();

    img.onload = function() {

        ctx.clearRect(0, 0, canvas.width, canvas.height);

        ctx.drawImage(img, 0, 0);

        updatePreview();

    };

    img.src = history[index];

}


document.getElementById("undoBtn").onclick = function() {

    if (historyIndex > 0) {

        historyIndex--;

        restoreHistory(historyIndex);

    }

};


document.getElementById("redoBtn").onclick = function() {

    if (historyIndex < history.length - 1) {

        historyIndex++;

        restoreHistory(historyIndex);

    }

};


// انتخاب ابزار

document.querySelectorAll(".tool").forEach(button => {

    button.onclick = function() {

        document.querySelectorAll(".tool").forEach(b => {
            b.classList.remove("active");
        });

        button.classList.add("active");

        currentTool = button.dataset.tool;

    };

});


// مختصات موس و لمس

function getPosition(e) {

    const rect = canvas.getBoundingClientRect();

    const clientX = e.clientX;
    const clientY = e.clientY;

    return {

        x: (clientX - rect.left) * canvas.width / rect.width,

        y: (clientY - rect.top) * canvas.height / rect.height

    };

}


// شروع نقاشی

canvas.addEventListener("pointerdown", function(e) {

    e.preventDefault();

    canvas.setPointerCapture(e.pointerId);

    const pos = getPosition(e);

    startX = pos.x;
    startY = pos.y;

    drawing = true;

    if (currentTool === "text") {

        const text = prompt("متن موردنظر را وارد کن:");

        if (text) {

            ctx.fillStyle = brushColor.value;

            ctx.font = "9px sans-serif";

            ctx.textAlign = "right";

            ctx.fillText(text, pos.x, pos.y);

            finishDrawing();

        }

        drawing = false;

        return;

    }

    if (currentTool === "pen" || currentTool === "eraser") {

        ctx.beginPath();

        ctx.moveTo(pos.x, pos.y);

    }

});


// حرکت قلم

canvas.addEventListener("pointermove", function(e) {

    const pos = getPosition(e);

    document.getElementById("coordinates").textContent =
        `X: ${Math.round(pos.x)} | Y: ${Math.round(pos.y)}`;

    if (!drawing) return;

    e.preventDefault();

    if (currentTool === "pen" || currentTool === "eraser") {

        ctx.lineWidth = brushSize.value;

        ctx.lineCap = "round";

        ctx.lineJoin = "round";

        ctx.strokeStyle = currentTool === "eraser"
            ? "#000000"
            : brushColor.value;

        ctx.lineTo(pos.x, pos.y);

        ctx.stroke();

        updatePreview();

    }

});


// پایان نقاشی

canvas.addEventListener("pointerup", function(e) {

    if (!drawing) return;

    const pos = getPosition(e);

    if (currentTool === "line") {

        ctx.beginPath();

        ctx.strokeStyle = brushColor.value;

        ctx.lineWidth = brushSize.value;

        ctx.moveTo(startX, startY);

        ctx.lineTo(pos.x, pos.y);

        ctx.stroke();

    }

    if (currentTool === "rect") {

        ctx.strokeStyle = brushColor.value;

        ctx.lineWidth = brushSize.value;

        ctx.strokeRect(
            startX,
            startY,
            pos.x - startX,
            pos.y - startY
        );

    }

    if (currentTool === "circle") {

        const radius = Math.hypot(
            pos.x - startX,
            pos.y - startY
        );

        ctx.beginPath();

        ctx.strokeStyle = brushColor.value;

        ctx.lineWidth = brushSize.value;

        ctx.arc(startX, startY, radius, 0, Math.PI * 2);

        ctx.stroke();

    }

    if (currentTool === "triangle") {

        ctx.beginPath();

        ctx.strokeStyle = brushColor.value;

        ctx.lineWidth = brushSize.value;

        ctx.moveTo(startX, startY);

        ctx.lineTo(pos.x, pos.y);

        ctx.lineTo(startX - (pos.x - startX), pos.y);

        ctx.closePath();

        ctx.stroke();

    }

    drawing = false;

    finishDrawing();

});


canvas.addEventListener("pointercancel", function() {

    drawing = false;

});


function finishDrawing() {

    updatePreview();

    saveHistory();

}


// پیش نمایش

function updatePreview() {

    pctx.clearRect(0, 0, 128, 64);

    pctx.drawImage(canvas, 0, 0);

}


// سیاه و سفید کردن

document.getElementById("grayBtn").onclick = function() {

    const image = ctx.getImageData(
        0, 0, canvas.width, canvas.height
    );

    const data = image.data;

    for (let i = 0; i < data.length; i += 4) {

        const gray =
            0.299 * data[i] +
            0.587 * data[i + 1] +
            0.114 * data[i + 2];

        const value = gray >= 128 ? 255 : 0;

        data[i] = value;
        data[i + 1] = value;
        data[i + 2] = value;

    }

    ctx.putImageData(image, 0, 0);

    finishDrawing();

};


// پاک کردن صفحه

document.getElementById("clearBtn").onclick = function() {

    if (!confirm("تمام نقاشی پاک شود؟")) return;

    ctx.fillStyle = "#000000";

    ctx.fillRect(0, 0, 128, 64);

    finishDrawing();

};


// وارد کردن عکس

document.getElementById("imageInput").onchange = function(e) {

    const file = e.target.files[0];

    if (!file) return;

    const reader = new FileReader();

    reader.onload = function(event) {

        const img = new Image();

        img.onload = function() {

            ctx.fillStyle = "#000000";

            ctx.fillRect(0, 0, 128, 64);

            const scale = Math.min(
                128 / img.width,
                64 / img.height
            );

            const width = img.width * scale;
            const height = img.height * scale;

            const x = (128 - width) / 2;
            const y = (64 - height) / 2;

            ctx.drawImage(img, x, y, width, height);

            finishDrawing();

        };

        img.src = event.target.result;

    };

    reader.readAsDataURL(file);

    e.target.value = "";

};


// وارد کردن GIF

document.getElementById("gifInput").onchange = function(e) {

    const file = e.target.files[0];

    if (!file) return;

    if (gifUrl) {
        URL.revokeObjectURL(gifUrl);
    }

    gifUrl = URL.createObjectURL(file);

    const container = document.getElementById("gifContainer");

    container.innerHTML = "";

    const img = document.createElement("img");

    img.src = gifUrl;

    img.className = "gif-preview";

    container.appendChild(img);

    const info = document.createElement("p");

    info.className = "muted";

    info.textContent =
        "GIF در پیش‌نمایش متحرک است. برای خروجی نمایشگر باید فریم‌های آن تبدیل شوند.";

    container.appendChild(info);

    e.target.value = "";

};


// ذخیره پروژه

document.getElementById("saveBtn").onclick = function() {

    const name = prompt("نام پروژه را وارد کن:");

    if (!name) return;

    const project = {

        id: Date.now(),

        name: name,

        image: canvas.toDataURL(),

        date: new Date().toLocaleString("fa-IR")

    };

    projects.push(project);

    try {

        localStorage.setItem(
            "yaldaProjects",
            JSON.stringify(projects)
        );

    } catch (error) {

        alert("فضای ذخیره مرورگر کافی نیست.");

        return;

    }

    renderProjects();

    alert("پروژه ذخیره شد! 🍉");

};


// نمایش پروژه‌ها

function renderProjects() {

    const container = document.getElementById("savedProjects");

    container.innerHTML = "";

    if (projects.length === 0) {

        container.innerHTML =
            '<p class="empty">هنوز پروژه‌ای ذخیره نشده است.</p>';

        return;

    }

    projects.forEach(project => {

        const item = document.createElement("div");

        item.className = "project-item";

        const title = document.createElement("div");

        title.textContent = project.name;

        const date = document.createElement("small");

        date.textContent = project.date;

        date.style.color = "#999";

        const open = document.createElement("button");

        open.textContent = "بازکردن";

        open.onclick = function() {

            const img = new Image();

            img.onload = function() {

                ctx.clearRect(0, 0, 128, 64);

                ctx.drawImage(img, 0, 0);

                finishDrawing();

            };

            img.src = project.image;

        };

        const remove = document.createElement("button");

        remove.textContent = "حذف";

        remove.onclick = function() {

            projects = projects.filter(p => p.id !== project.id);

            localStorage.setItem(
                "yaldaProjects",
                JSON.stringify(projects)
            );

            renderProjects();

        };

        item.appendChild(title);

        item.appendChild(date);

        item.appendChild(open);

        item.appendChild(remove);

        container.appendChild(item);

    });

}


// خروجی PNG

document.getElementById("downloadBtn").onclick = function() {

    const link = document.createElement("a");

    link.download = "yalda-pixel.png";

    link.href = canvas.toDataURL("image/png");

    link.click();

};


// اتصال سخت افزاری

document.getElementById("connectBtn").onclick = function() {

    alert(
        "ارتباط USB با Raspberry Pi Pico در نسخه سخت‌افزاری پروژه پیاده‌سازی خواهد شد."
    );

};
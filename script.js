/* =====================================
   FACE RECOGNITION ATTENDANCE SYSTEM
===================================== */

// Local storage keys
const STUDENT_KEY = "attendance_students";
const ATTENDANCE_KEY = "attendance_records";

// Get HTML elements
const video = document.getElementById("video");
const registrationForm = document.getElementById("registrationForm");

const startCameraBtn = document.getElementById("startCameraBtn");
const stopCameraBtn = document.getElementById("stopCameraBtn");

const recognitionStatus = document.getElementById("recognitionStatus");
const recognizedStudent = document.getElementById("recognizedStudent");

const attendanceTable = document.getElementById("attendanceTable");
const totalStudents = document.getElementById("totalStudents");
const todayAttendance = document.getElementById("todayAttendance");

const exportBtn = document.getElementById("exportBtn");

// Variables
let cameraStream = null;
let modelsLoaded = false;
let recognitionRunning = false;
let processingFace = false;
let recognitionTimer = null;

// Load saved data
let students = JSON.parse(localStorage.getItem(STUDENT_KEY)) || [];
let attendance = JSON.parse(localStorage.getItem(ATTENDANCE_KEY)) || [];


/* =====================================
   SAVE DATA
===================================== */

function saveStudents() {
    localStorage.setItem(STUDENT_KEY, JSON.stringify(students));
}

function saveAttendance() {
    localStorage.setItem(ATTENDANCE_KEY, JSON.stringify(attendance));
}


/* =====================================
   DATE AND TIME
===================================== */

function getToday() {
    const now = new Date();

    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}

function getCurrentTime() {
    return new Date().toLocaleTimeString("en-IN");
}


/* =====================================
   LOAD FACE RECOGNITION MODELS
===================================== */

async function loadModels() {

    if (modelsLoaded) {
        return;
    }

    if (typeof faceapi === "undefined") {
        throw new Error("Face recognition library not loaded.");
    }

    recognitionStatus.textContent = "Loading face recognition models...";

    const MODEL_URL = "https://cdn.jsdelivr.net/gh/justadudewhohacks/face-api.js@master/weights";

    await faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL);

    await faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL);

    await faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL);

    modelsLoaded = true;

    recognitionStatus.textContent = "Face recognition models loaded successfully.";
}


/* =====================================
   START CAMERA
===================================== */

startCameraBtn.addEventListener("click", async function () {

    try {

        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            throw new Error("Camera is not supported by this browser.");
        }

        if (cameraStream) {
            return;
        }

        recognitionStatus.textContent = "Requesting camera permission...";

        cameraStream = await navigator.mediaDevices.getUserMedia({
            video: {
                facingMode: "user"
            },
            audio: false
        });

        video.srcObject = cameraStream;

        await new Promise(resolve => {
            video.onloadedmetadata = resolve;
        });

        await video.play();

        await loadModels();

        recognitionRunning = true;

        recognitionStatus.textContent = "Camera is ready. Looking for faces...";

        recognitionLoop();

    } catch (error) {

        console.error(error);

        recognitionStatus.textContent =
            "Error: " + error.message +
            ". Check camera permission and model files.";

        stopCamera();

    }

});


/* =====================================
   STOP CAMERA
===================================== */

stopCameraBtn.addEventListener("click", stopCamera);

function stopCamera() {

    recognitionRunning = false;

    if (recognitionTimer) {
        clearTimeout(recognitionTimer);
        recognitionTimer = null;
    }

    if (cameraStream) {

        cameraStream.getTracks().forEach(track => track.stop());

        cameraStream = null;
    }

    video.srcObject = null;

    recognitionStatus.textContent = "Camera stopped.";

    recognizedStudent.textContent = "No student recognised.";

}


/* =====================================
   DETECT FACE
===================================== */

async function detectFace() {

    const detection = await faceapi
        .detectSingleFace(
            video,
            new faceapi.TinyFaceDetectorOptions()
        )
        .withFaceLandmarks()
        .withFaceDescriptor();

    return detection;
}


/* =====================================
   REGISTER STUDENT
===================================== */

registrationForm.addEventListener("submit", async function (event) {

    event.preventDefault();

    const name = document.getElementById("studentName").value.trim();

    const rollNumber = document.getElementById("rollNumber").value.trim();

    const consent = document.getElementById("consent").checked;

    if (!name || !rollNumber) {
        alert("Please enter student name and roll number.");
        return;
    }

    if (!consent) {
        alert("Student consent is required.");
        return;
    }

    if (!cameraStream || !modelsLoaded) {
        alert("Please start the camera and wait for models to load.");
        return;
    }

    if (students.some(student =>
        student.rollNumber.toLowerCase() === rollNumber.toLowerCase()
    )) {
        alert("This roll number is already registered.");
        return;
    }

    try {

        recognitionStatus.textContent = "Capturing face...";

        const detection = await detectFace();

        if (!detection) {
            alert("No face detected. Look directly at the camera and try again.");
            return;
        }

        const student = {

            name: name,

            rollNumber: rollNumber,

            descriptor: Array.from(detection.descriptor)

        };

        students.push(student);

        saveStudents();

        registrationForm.reset();

        updateDashboard();

        alert("Student registered successfully!");

        recognitionStatus.textContent = "Student registration completed.";

    } catch (error) {

        console.error(error);

        alert("Unable to register student. Please try again.");

    }

});


/* =====================================
   FACE RECOGNITION
===================================== */

async function recognizeStudent(detection) {

    if (students.length === 0) {
        return null;
    }

    const labeledDescriptors = students.map(student => {

        return new faceapi.LabeledFaceDescriptors(
            student.rollNumber,
            [
                new Float32Array(student.descriptor)
            ]
        );

    });

    const faceMatcher = new faceapi.FaceMatcher(
        labeledDescriptors,
        0.50
    );

    const result = faceMatcher.findBestMatch(detection.descriptor);

    if (result.label === "unknown") {
        return null;
    }

    return students.find(student =>
        student.rollNumber === result.label
    );

}


/* =====================================
   MARK ATTENDANCE
===================================== */

function markAttendance(student) {

    const today = getToday();

    const alreadyMarked = attendance.some(record =>
        record.rollNumber === student.rollNumber &&
        record.date === today
    );

    if (alreadyMarked) {

        recognitionStatus.textContent = "Attendance already marked today.";

        recognizedStudent.textContent =
            student.name + " (" + student.rollNumber + ")";

        return;

    }

    const record = {

        name: student.name,

        rollNumber: student.rollNumber,

        date: today,

        time: getCurrentTime(),

        status: "Present"

    };

    attendance.push(record);

    saveAttendance();

    updateDashboard();

    renderAttendance();

    recognitionStatus.textContent = "Attendance marked successfully!";

    recognizedStudent.textContent =
        student.name + " (" + student.rollNumber + ")";

}


/* =====================================
   RECOGNITION LOOP
===================================== */

async function recognitionLoop() {

    if (!recognitionRunning || processingFace) {
        return;
    }

    processingFace = true;

    try {

        const detection = await detectFace();

        if (!recognitionRunning) {
            return;
        }

        if (!detection) {

            recognitionStatus.textContent = "No face detected.";

            recognizedStudent.textContent = "Looking for a face...";

            return;
        }

        const student = await recognizeStudent(detection);

        if (!recognitionRunning) {
            return;
        }

        if (student) {

            recognizedStudent.textContent =
                student.name + " (" + student.rollNumber + ")";

            markAttendance(student);

        } else {

            recognitionStatus.textContent = "Unknown face detected.";

            recognizedStudent.textContent = "Unknown";

        }

    } catch (error) {

        console.error(error);

        recognitionStatus.textContent = "Face recognition error.";

    } finally {

        processingFace = false;

        if (recognitionRunning) {

            recognitionTimer = setTimeout(recognitionLoop, 1200);

        }

    }

}


/* =====================================
   DISPLAY ATTENDANCE RECORDS
===================================== */

function renderAttendance() {

    attendanceTable.innerHTML = "";

    const dateFilter = document.getElementById(
        "attendanceDateFilter"
    );

    const selectedDate = dateFilter ? dateFilter.value : "";

    const filteredAttendance = selectedDate
        ? attendance.filter(record => record.date === selectedDate)
        : attendance;

    if (filteredAttendance.length === 0) {

        attendanceTable.innerHTML = `
            <tr>
                <td colspan="5">No attendance records found.</td>
            </tr>
        `;

        return;
    }

    filteredAttendance.forEach(record => {

        const row = document.createElement("tr");

        [
            record.rollNumber,
            record.name,
            record.date,
            record.time,
            record.status
        ].forEach(value => {

            const cell = document.createElement("td");

            cell.textContent = value;

            row.appendChild(cell);

        });

        attendanceTable.appendChild(row);

    });

}

/* =====================================
   STUDENT MANAGEMENT
===================================== */

function renderStudents() {

    const studentTable = document.getElementById("studentTable");

    studentTable.innerHTML = "";

    const searchInput = document.getElementById("searchStudent");

    const searchText = searchInput
        ? searchInput.value.trim().toLowerCase()
        : "";

    const filteredStudents = students.filter(student =>
        student.name.toLowerCase().includes(searchText) ||
        String(student.rollNumber).toLowerCase().includes(searchText)
    );

    if (filteredStudents.length === 0) {
        studentTable.innerHTML = `
            <tr>
                <td colspan="3">No matching students found.</td>
            </tr>
        `;
        return;
    }

    filteredStudents.forEach(student => {

        const row = document.createElement("tr");

        const rollCell = document.createElement("td");
        rollCell.textContent = student.rollNumber;

        const nameCell = document.createElement("td");
        nameCell.textContent = student.name;

        const actionCell = document.createElement("td");

        const deleteButton = document.createElement("button");
        deleteButton.textContent = "Delete";
        deleteButton.type = "button";

        deleteButton.addEventListener("click", function () {
            deleteStudent(student.rollNumber);
        });

        actionCell.appendChild(deleteButton);

        row.appendChild(rollCell);
        row.appendChild(nameCell);
        row.appendChild(actionCell);

        studentTable.appendChild(row);

    });

}

function deleteStudent(rollNumber) {

    const confirmDelete = confirm(
        "Are you sure you want to delete this student?"
    );

    if (!confirmDelete) {
        return;
    }

    students = students.filter(student =>
        student.rollNumber !== rollNumber
    );

    saveStudents();

    updateDashboard();

    alert("Student deleted successfully!");

}

/* =====================================
   UPDATE DASHBOARD
===================================== */

function updateDashboard() {

    totalStudents.textContent = students.length;

    const today = getToday();

    const count = attendance.filter(record =>
        record.date === today
    ).length;

    todayAttendance.textContent = count;

    renderStudents();

}



/* =====================================
   EXPORT ATTENDANCE TO CSV
===================================== */

exportBtn.addEventListener("click", function () {

    if (attendance.length === 0) {

        alert("No attendance records available.");

        return;
    }

    const headers = [
        "Roll Number",
        "Student Name",
        "Date",
        "Time",
        "Status"
    ];

    const rows = attendance.map(record => [

        record.rollNumber,
        record.name,
        record.date,
        record.time,
        record.status

    ]);

    function escapeCSV(value) {

        let text = String(value ?? "");

        // Prevent spreadsheet formula injection
        if (/^[\s]*[=+\-@]/.test(text)) {
            text = "'" + text;
        }

        return '"' + text.replace(/"/g, '""') + '"';

    }

    const csvContent = [
        headers,
        ...rows
    ].map(row =>
        row.map(escapeCSV).join(",")
    ).join("\r\n");

    const blob = new Blob(
        ["\uFEFF" + csvContent],
        { type: "text/csv;charset=utf-8;" }
    );

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");

    link.href = url;

    link.download = "attendance_records.csv";

    document.body.appendChild(link);

    link.click();

    link.remove();

    setTimeout(() => URL.revokeObjectURL(url), 1000);

});


/* =====================================
   INITIALIZE APPLICATION
===================================== */

updateDashboard();

renderAttendance();
document.getElementById("attendanceDateFilter")
    .addEventListener("change", renderAttendance);

document.getElementById("clearDateFilter")
    .addEventListener("click", function () {

        document.getElementById("attendanceDateFilter").value = "";

        renderAttendance();

    });
recognitionStatus.textContent = "Start the camera to begin.";
document.getElementById("searchStudent").addEventListener("input",  function () {
   renderStudents();
});
/* =====================================
   ADMINISTRATOR LOGIN
===================================== */

const adminLoginForm = document.getElementById("adminLoginForm");
const adminLoginSection = document.getElementById("adminLogin");
const loginMessage = document.getElementById("loginMessage");
const logoutBtn = document.getElementById("logoutBtn");

function showAdminDashboard() {

    const adminSections = document.querySelectorAll(".admin-only");

    alert("Administrator sections found: " + adminSections.length);

    adminSections.forEach(section => {
        section.style.setProperty("display", "block", "important");
    });

    adminLoginSection.style.display = "none";
    logoutBtn.style.display = "block";
    logoutBtn.style.visibility = "visible";

}

function hideAdminDashboard() {

    document.querySelectorAll(".admin-only").forEach(section => {
        section.style.display = "none";
    });

    adminLoginSection.style.display = "block";
    logoutBtn.style.display = "none";

    adminLoginForm.reset();
    loginMessage.textContent = "";

    stopCamera();

}

adminLoginForm.addEventListener("submit", function(event) {

    event.preventDefault();

    const username = document.getElementById("adminUsername").value.trim();

    const password = document.getElementById("adminPassword").value;

    if (username === "admin" && password === "admin123") {

        loginMessage.textContent = "Login successful!";

        showAdminDashboard();

    } else {

        loginMessage.textContent = "Invalid username or password.";

    }

});

logoutBtn.addEventListener("click", function() {

    hideAdminDashboard();

    alert("Administrator logged out successfully.");

});

// Start with administrator sections hidden
hideAdminDashboard();                                                         

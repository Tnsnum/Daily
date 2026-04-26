(function() {
    "use strict";

    // DOM элементы
    const addBtn = document.getElementById('addBtn');
    const modalOverlay = document.getElementById('modalOverlay');
    const modalTitle = document.getElementById('modalTitle');
    const cancelBtn = document.getElementById('cancelBtn');
    const saveBtn = document.getElementById('saveBtn');
    const deleteBtn = document.getElementById('deleteBtn');
    const taskNameInput = document.getElementById('taskName');
    const startTimeInput = document.getElementById('startTime');
    const endTimeInput = document.getElementById('endTime');
    const borderColorInput = document.getElementById('borderColor');
    const taskList = document.getElementById('taskList');
    const emptyState = document.getElementById('emptyState');
    const currentTimeDisplay = document.getElementById('currentTime');
    const dayTitle = document.getElementById('dayTitle');
    
    // Настройки
    const settingsToggle = document.getElementById('settingsToggle');
    const settingsOverlay = document.getElementById('settingsOverlay');
    const closeSettings = document.getElementById('closeSettings');
    const themeSelect = document.getElementById('themeSelect');
    const beepCountInput = document.getElementById('beepCount');
    const beepIntervalInput = document.getElementById('beepInterval');
    const saveScheduleCheck = document.getElementById('saveSchedule');

    // Состояние
    let tasks = [];
    let editingIndex = -1;
    let lastActiveTaskId = null;
    let audioCtx = null;
    
    // Настройки
    let settings = {
        theme: 'dark',
        beepCount: 2,
        beepInterval: 0.5,
        saveSchedule: true
    };
    
    // Дни недели
    const daysOfWeek = ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'];

    // === Звук ===
    function playBeeps() {
        const count = settings.beepCount;
        const interval = settings.beepInterval;
        
        try {
            if (!audioCtx) {
                audioCtx = new (window.AudioContext || window.webkitAudioContext)();
            }
            
            for (let i = 0; i < count; i++) {
                const now = audioCtx.currentTime + (i * interval);
                
                const osc = audioCtx.createOscillator();
                const gain = audioCtx.createGain();
                osc.connect(gain);
                gain.connect(audioCtx.destination);
                osc.frequency.value = 880 + (i * 100);
                osc.type = 'sine';
                gain.gain.setValueAtTime(0.3, now);
                gain.gain.exponentialRampToValueAtTime(0.01, now + 0.15);
                osc.start(now);
                osc.stop(now + 0.15);
            }
        } catch(e) {
            console.log('Звук не поддерживается');
        }
    }

    // === Загрузка/сохранение ===
    function getStorageKey() {
        if (settings.saveSchedule) {
            const dayIndex = new Date().getDay();
            return 'schedule_' + daysOfWeek[dayIndex];
        }
        return 'schedule_default';
    }

    function loadTasks() {
        const key = getStorageKey();
        const saved = localStorage.getItem(key);
        
        // Если saveSchedule включен и для этого дня нет расписания — пробуем загрузить дефолтное
        if (!saved && settings.saveSchedule) {
            const defaultSaved = localStorage.getItem('schedule_default');
            if (defaultSaved) {
                try {
                    tasks = JSON.parse(defaultSaved);
                    renderTasks();
                    return;
                } catch(e) {}
            }
            tasks = [];
            renderTasks();
            return;
        }
        
        if (saved) {
            try {
                tasks = JSON.parse(saved);
            } catch(e) {
                tasks = [];
            }
        } else {
            tasks = [];
        }
        renderTasks();
    }

    function saveTasks() {
        const key = getStorageKey();
        localStorage.setItem(key, JSON.stringify(tasks));
    }

    function loadSettings() {
        const saved = localStorage.getItem('plannerSettings');
        if (saved) {
            try {
                settings = { ...settings, ...JSON.parse(saved) };
            } catch(e) {}
        }
        applySettings();
    }

    function saveSettings() {
        localStorage.setItem('plannerSettings', JSON.stringify(settings));
    }

    function applySettings() {
        themeSelect.value = settings.theme;
        beepCountInput.value = settings.beepCount;
        beepIntervalInput.value = settings.beepInterval;
        saveScheduleCheck.checked = settings.saveSchedule;
        
        document.body.className = settings.theme === 'light' ? 'light' : '';
    }

    // === Форматирование ===
    function formatDuration(minutes) {
        if (minutes >= 60) {
            const hours = Math.floor(minutes / 60);
            const mins = minutes % 60;
            if (mins === 0) return `${hours}ч`;
            return `${hours}ч ${mins}м`;
        }
        return `${minutes}м`;
    }

    function formatTimeStr(hours, minutes) {
        return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
    }

    function timeToMinutes(timeStr) {
        const parts = timeStr.split(':');
        if (parts.length !== 2) return -1;
        const hours = parseInt(parts[0]);
        const minutes = parseInt(parts[1]);
        if (isNaN(hours) || isNaN(minutes)) return -1;
        return hours * 60 + minutes;
    }

    function isValidTime(timeStr) {
        const parts = timeStr.split(':');
        if (parts.length !== 2) return false;
        const hours = parseInt(parts[0]);
        const minutes = parseInt(parts[1]);
        return !isNaN(hours) && !isNaN(minutes) && 
               hours >= 0 && hours <= 23 && 
               minutes >= 0 && minutes <= 59 && 
               timeStr.length === 5;
    }

    function autoFormatTime(input) {
        let value = input.value.replace(/[^0-9]/g, '');
        if (value.length >= 3) {
            value = value.slice(0, 2) + ':' + value.slice(2, 4);
        }
        input.value = value.slice(0, 5);
    }

    function getTaskStatus(startMinutes, endMinutes) {
        const now = new Date();
        const currentMinutes = now.getHours() * 60 + now.getMinutes();
        if (currentMinutes >= startMinutes && currentMinutes < endMinutes) return 'active';
        return 'idle';
    }

    function sortTasks() {
        tasks.sort((a, b) => timeToMinutes(a.start) - timeToMinutes(b.start));
    }

    // === Отрисовка ===
    function renderTasks() {
        sortTasks();
        taskList.innerHTML = '';
        
        if (tasks.length === 0) {
            emptyState.classList.add('show');
            return;
        }
        
        emptyState.classList.remove('show');
        
        let currentActiveId = null;
        
        tasks.forEach((task, index) => {
            const startMin = timeToMinutes(task.start);
            const endMin = timeToMinutes(task.end);
            if (startMin < 0 || endMin < 0) return;
            
            const duration = endMin - startMin;
            const status = getTaskStatus(startMin, endMin);
            if (status === 'active') currentActiveId = index;
            
            const taskElement = document.createElement('div');
            taskElement.className = `task-item ${status}`;
            taskElement.style.setProperty('--active-color', task.color || '#a855f7');
            taskElement.innerHTML = `
                <div class="task-info">
                    <div class="task-name">${escapeHtml(task.name)}</div>
                    <div class="task-time">${task.start} – ${task.end}</div>
                </div>
                <div class="task-duration">${formatDuration(duration)}</div>
            `;
            taskElement.addEventListener('click', () => editTask(index));
            taskList.appendChild(taskElement);
        });
        
        if (currentActiveId !== lastActiveTaskId && currentActiveId !== null && lastActiveTaskId !== undefined) {
            playBeeps();
        }
        lastActiveTaskId = currentActiveId;
    }

    function escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    // === Задачи ===
    function addTask() {
        const name = taskNameInput.value.trim();
        const start = startTimeInput.value;
        const end = endTimeInput.value;
        const color = borderColorInput.value;
        
        if (!name) { taskNameInput.style.borderColor = '#ef4444'; taskNameInput.focus(); return; }
        if (!isValidTime(start)) { startTimeInput.style.borderColor = '#ef4444'; startTimeInput.focus(); return; }
        if (!isValidTime(end)) { endTimeInput.style.borderColor = '#ef4444'; endTimeInput.focus(); return; }
        if (timeToMinutes(end) <= timeToMinutes(start)) { endTimeInput.style.borderColor = '#ef4444'; return; }
        
        tasks.push({ name, start, end, color });
        saveTasks();
        renderTasks();
        closeModal();
    }

    function editTask(index) {
        editingIndex = index;
        const task = tasks[index];
        modalTitle.textContent = 'Редактировать';
        taskNameInput.value = task.name;
        startTimeInput.value = task.start;
        endTimeInput.value = task.end;
        borderColorInput.value = task.color || '#a855f7';
        saveBtn.textContent = 'Сохранить';
        deleteBtn.style.display = 'block';
        resetInputStyles();
        openModal();
    }

    function saveEdit() {
        if (editingIndex < 0) return;
        const name = taskNameInput.value.trim();
        const start = startTimeInput.value;
        const end = endTimeInput.value;
        const color = borderColorInput.value;
        if (!name || !isValidTime(start) || !isValidTime(end)) return;
        
        tasks[editingIndex] = { name, start, end, color };
        saveTasks();
        renderTasks();
        closeModal();
    }

    function deleteCurrentTask() {
        if (editingIndex < 0) return;
        tasks.splice(editingIndex, 1);
        saveTasks();
        renderTasks();
        closeModal();
    }

    function openModal() {
        modalOverlay.classList.add('open');
        taskNameInput.focus();
    }

    function closeModal() {
        modalOverlay.classList.remove('open');
        editingIndex = -1;
        taskNameInput.value = '';
        startTimeInput.value = '';
        endTimeInput.value = '';
        borderColorInput.value = '#a855f7';
        saveBtn.textContent = 'Добавить';
        deleteBtn.style.display = 'none';
        modalTitle.textContent = 'Новая задача';
        resetInputStyles();
    }

    function resetInputStyles() {
        taskNameInput.style.borderColor = '';
        startTimeInput.style.borderColor = '';
        endTimeInput.style.borderColor = '';
    }

    // === Настройки ===
    function openSettings() {
        settingsOverlay.classList.add('open');
    }

    function closeSettingsPanel() {
        settingsOverlay.classList.remove('open');
        
        // Сохраняем настройки
        const oldSaveSchedule = settings.saveSchedule;
        
        settings.theme = themeSelect.value;
        settings.beepCount = Math.max(1, Math.min(10, parseInt(beepCountInput.value) || 2));
        settings.beepInterval = Math.max(0.1, Math.min(5, parseFloat(beepIntervalInput.value) || 0.5));
        settings.saveSchedule = saveScheduleCheck.checked;
        
        applySettings();
        saveSettings();
        
        // Если изменился режим сохранения — перезагружаем задачи
        if (oldSaveSchedule !== settings.saveSchedule) {
            loadTasks();
        }
    }

    // === Дата/время ===
    function updateDateTime() {
        const now = new Date();
        currentTimeDisplay.textContent = formatTimeStr(now.getHours(), now.getMinutes());
        dayTitle.textContent = daysOfWeek[now.getDay()];
    }

    // === События ===
    function bindEvents() {
        addBtn.addEventListener('click', () => {
            editingIndex = -1;
            closeModal();
            openModal();
            const now = new Date();
            const nextHour = (now.getHours() + 1) % 24;
            startTimeInput.value = formatTimeStr(now.getHours(), 0);
            endTimeInput.value = formatTimeStr(nextHour, 0);
        });
        
        cancelBtn.addEventListener('click', closeModal);
        saveBtn.addEventListener('click', () => editingIndex >= 0 ? saveEdit() : addTask());
        deleteBtn.addEventListener('click', deleteCurrentTask);
        
        modalOverlay.addEventListener('click', (e) => {
            if (e.target === modalOverlay) closeModal();
        });
        
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                if (settingsOverlay.classList.contains('open')) closeSettingsPanel();
                else if (modalOverlay.classList.contains('open')) closeModal();
            }
            if (e.key === 'Enter' && modalOverlay.classList.contains('open')) {
                editingIndex >= 0 ? saveEdit() : addTask();
            }
        });
        
        startTimeInput.addEventListener('input', () => { autoFormatTime(startTimeInput); resetInputStyles(); });
        endTimeInput.addEventListener('input', () => { autoFormatTime(endTimeInput); resetInputStyles(); });
        
        // Настройки
        settingsToggle.addEventListener('click', openSettings);
        closeSettings.addEventListener('click', closeSettingsPanel);
        settingsOverlay.addEventListener('click', (e) => {
            if (e.target === settingsOverlay) closeSettingsPanel();
        });
    }

    // === Инициализация ===
    function init() {
        loadSettings();
        loadTasks();
        bindEvents();
        updateDateTime();
        console.log('✅ Планировщик готов');
        
        // Проверка каждые 15 секунд
        setInterval(() => {
            updateDateTime();
            renderTasks();
        }, 15000);
    }

    init();
})();
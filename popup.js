// FocusFlow - popup.js (simple)
// Data model stored in chrome.storage.local as { tasks: [...], running: {id, start} }
// Each task: { id, title, category, priority, elapsed (ms), running (bool), done (bool), createdAt }

const $ = id => document.getElementById(id);
const tasksList = $('tasksList');
const taskForm = $('taskForm');
const titleInput = $('title');
const categoryInput = $('category');
const priorityInput = $('priority');
const totalTimeLabel = $('totalTime');
const clearCompletedBtn = $('clearCompleted');
const exportBtn = $('exportBtn');

let state = { tasks: [], running: null }; // initialize

// Helpers
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2,6);
const msToHuman = ms => {
  const s = Math.floor(ms/1000);
  const h = Math.floor(s/3600);
  const m = Math.floor((s%3600)/60);
  const sec = s%60;
  if(h) return `${h}h ${m}m`;
  if(m) return `${m}m ${sec}s`;
  return `${sec}s`;
};

function saveState(){
  chrome.storage.local.set({ focusflow_state: state });
}

function loadState(){
  chrome.storage.local.get('focusflow_state', res => {
    if(res.focusflow_state) state = res.focusflow_state;
    render();
  });
}

function addTask(title, category, priority){
  const t = {
    id: uid(),
    title,
    category,
    priority,
    elapsed: 0,
    running: false,
    done: false,
    createdAt: Date.now()
  };
  state.tasks.unshift(t);
  saveState();
  render();
}

function removeTask(id){
  state.tasks = state.tasks.filter(t => t.id !== id);
  if(state.running && state.running.id === id) state.running = null;
  saveState();
  render();
}

function toggleDone(id){
  const t = state.tasks.find(x => x.id === id);
  if(!t) return;
  t.done = !t.done;
  // if marking done and task was running, stop timer
  if(t.done && t.running){
    stopTimer(id);
  }
  saveState();
  render();
}

// Timer logic (no background tick). We store start timestamp when started.
// When calculating displayed elapsed: task.elapsed + (now - start) if running.
function startTimer(id){
  // stop any running task first (single running task)
  if(state.running && state.running.id !== id){
    stopTimer(state.running.id);
  }
  const t = state.tasks.find(x => x.id === id);
  if(!t || t.done) return;
  t.running = true;
  state.running = { id, start: Date.now() };
  saveState();
  render();
}

function pauseTimer(id){
  const t = state.tasks.find(x => x.id === id);
  if(!t) return;
  if(!t.running) return;
  // accumulate elapsed
  if(state.running && state.running.id === id){
    const delta = Date.now() - state.running.start;
    t.elapsed = (t.elapsed || 0) + delta;
    state.running = null;
  }
  t.running = false;
  saveState();
  render();
}

function stopTimer(id){
  pauseTimer(id);
}

function getTaskElapsed(t){
  let base = t.elapsed || 0;
  if(state.running && state.running.id === t.id){
    base += (Date.now() - state.running.start);
  }
  return base;
}

// UI rendering
function render(){
  // render tasks list
  tasksList.innerHTML = '';
  const tasks = state.tasks;
  tasks.forEach(t => {
    const li = document.createElement('li');
    li.className = 'task';
    const info = document.createElement('div');
    info.className = 'info';
    const title = document.createElement('div');
    title.className = 'title' + (t.done ? ' done' : '');
    title.textContent = t.title;
    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.textContent = `${t.category} • ${t.priority} • ${msToHuman(getTaskElapsed(t))}`;
    info.appendChild(title);
    info.appendChild(meta);

    const controls = document.createElement('div');
    controls.className = 'controls';

    let startBtn = document.createElement('button');
    startBtn.className = 'start-btn';
    startBtn.textContent = t.running ? 'Pause' : 'Start';
    startBtn.onclick = () => {
      if(t.running) pauseTimer(t.id);
      else startTimer(t.id);
    };

    let doneBtn = document.createElement('button');
    doneBtn.className = 'done-btn';
    doneBtn.textContent = t.done ? 'Undone' : 'Done';
    doneBtn.onclick = () => toggleDone(t.id);

    let delBtn = document.createElement('button');
    delBtn.className = 'delete-btn';
    delBtn.textContent = 'Delete';
    delBtn.onclick = () => {
      if(confirm('Delete this task?')) removeTask(t.id);
    };

    controls.appendChild(startBtn);
    controls.appendChild(doneBtn);
    controls.appendChild(delBtn);

    li.appendChild(info);
    li.appendChild(controls);
    tasksList.appendChild(li);
  });

  // update total time today (sum elapsed of tasks created today)
  const startOfDay = new Date();
  startOfDay.setHours(0,0,0,0);
  const totalMs = state.tasks.reduce((acc, t) => {
    // Count all tasks (we'll include tasks regardless of creation date to keep simple),
    // but to make it "today" you could check t.createdAt >= startOfDay.getTime()
    return acc + getTaskElapsed(t);
  }, 0);
  totalTimeLabel.textContent = msToHuman(totalMs);
}

// form handlers
taskForm.addEventListener('submit', e => {
  e.preventDefault();
  const title = titleInput.value.trim();
  if(!title) return;
  addTask(title, categoryInput.value, priorityInput.value);
  titleInput.value = '';
});

// periodic UI update while popup open
let uiInterval = null;
function startUIUpdater(){
  if(uiInterval) clearInterval(uiInterval);
  uiInterval = setInterval(() => render(), 900);
}
function stopUIUpdater(){ if(uiInterval) clearInterval(uiInterval); }

// clear completed
clearCompletedBtn.addEventListener('click', () => {
  state.tasks = state.tasks.filter(t => !t.done);
  saveState();
  render();
});

// export tasks (simple JSON)
exportBtn.addEventListener('click', () => {
  const data = JSON.stringify(state.tasks, null, 2);
  const blob = new Blob([data], {type: 'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'focusflow_tasks.json';
  a.click();
  URL.revokeObjectURL(url);
});

// load on open
document.addEventListener('DOMContentLoaded', () => {
  loadState();
  startUIUpdater();
});

// stop updater on close
window.addEventListener('unload', () => {
  stopUIUpdater();
  // ensure any running timers remain stored (they already are)
  saveState();
});

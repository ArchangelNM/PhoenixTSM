/* ---------- State ---------- */
let adminData = null;

/* ---------- small helpers ---------- */
const element = id => document.getElementById(id);
if (typeof API_URL === 'undefined') {
  var API_URL = 'http://localhost:3000/api';
}

/* ---------- Init ---------- */
async function init() {
  try {
    const response = await fetch(`${API_URL}/admin`);
    
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }
    
    adminData = await response.json();
    
    // Ensure data structure exists
    if (!adminData) adminData = {};
    if (!adminData.globalLabels) adminData.globalLabels = {};
    if (!adminData.columnMarkersConfig) adminData.columnMarkersConfig = {};
    if (!adminData.squads) adminData.squads = [];
    
    renderGlobalLabels();
    renderDayMarkers();
    renderSquads();
  } catch (error) {
    console.error('Failed to load admin data:', error);
    // Show error in UI
    const container = document.querySelector('.container');
    if (container) {
      const errorDiv = document.createElement('div');
      errorDiv.className = 'error-message';
      errorDiv.innerHTML = `
        <h3>Error Loading Admin Data</h3>
        <p>${error.message}</p>
        <p>Check that the server is running and accessible at ${API_URL}/admin</p>
        <button onclick="location.reload()">Retry</button>
      `;
      container.appendChild(errorDiv);
    }
  }
}

// Call init when DOM is loaded
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}

/* ---------- Global Labels ---------- */
function renderGlobalLabels() {
  const list = element('globalLabelsList'); 
  if (!list) return;
  
  list.innerHTML = '';
  
  if (!adminData || !adminData.globalLabels || Object.keys(adminData.globalLabels).length === 0) {
    list.innerHTML = '<div class="no-items">No global labels defined yet.</div>';
    return;
  }
  
  Object.entries(adminData.globalLabels).forEach(([code, l]) => {
    const row = document.createElement('div');
    row.className = 'label-item';
    row.innerHTML = `
      <div style="display: flex; align-items: center; gap: 10px;">
        <div class="color-preview" style="background-color: ${l.color}; width: 20px; height: 20px;"></div>
        <div>
          <strong>${code}</strong> - ${l.name}
          ${l.trackable ? '<span style="color: #2ecc71; font-size: 0.9em;">(Trackable)</span>' : ''}
        </div>
      </div>
      <button class="control-btn delete" data-code="${code}">Delete</button>`;
    
    const deleteBtn = row.querySelector('button');
    deleteBtn.onclick = () => {
      if (confirm(`Delete global label "${code} - ${l.name}"?`)) {
        deleteGlobalLabel(code);
      }
    };
    
    list.appendChild(row);
  });
}

function deleteGlobalLabel(code) {
  if (adminData && adminData.globalLabels && adminData.globalLabels[code]) {
    delete adminData.globalLabels[code];
    saveAdmin();
    renderGlobalLabels();
  }
}

element('addGlobalLabelBtn').onclick = () => {
  const code = element('newGlobalCode').value.trim().toUpperCase();
  const name = element('newGlobalName').value.trim();
  const color = element('newGlobalColor').value;
  const track = element('newGlobalTrackable').checked;
  
  if (!code || code.length < 2 || code.length > 3) {
    alert('Code must be 2-3 letters');
    return;
  }
  
  if (!name) {
    alert('Name is required');
    return;
  }
  
  if (adminData.globalLabels[code]) {
    alert(`Label code "${code}" already exists`);
    return;
  }
  
  adminData.globalLabels[code] = { name, color, trackable: track };
  saveAdmin();
  renderGlobalLabels();
  
  // Clear form
  element('newGlobalCode').value = '';
  element('newGlobalName').value = '';
  element('newGlobalColor').value = '#3498db';
  element('newGlobalTrackable').checked = false;
};

/* ---------- Day Markers ---------- */
function renderDayMarkers() {
  const list = element('dayMarkersList');
  if (!list) return;
  
  list.innerHTML = '';
  
  if (!adminData || !adminData.columnMarkersConfig || Object.keys(adminData.columnMarkersConfig).length === 0) {
    list.innerHTML = '<div class="no-items">No day markers defined yet.</div>';
    return;
  }
  
  Object.entries(adminData.columnMarkersConfig).forEach(([key, m]) => {
    const row = document.createElement('div');
    row.className = 'label-item';
    row.innerHTML = `
      <div style="display: flex; align-items: center; gap: 10px;">
        <div class="color-preview" style="background-color: ${m.borderColor}; width: 20px; height: 20px; border: 2px solid ${m.borderColor};"></div>
        <div>
          <strong>${m.name}</strong>
          ${m.disableScheduling ? '<span style="color: #e74c3c; font-size: 0.9em;">(No scheduling)</span>' : ''}
        </div>
      </div>
      <button class="control-btn delete" data-key="${key}">Delete</button>`;
    
    const deleteBtn = row.querySelector('button');
    deleteBtn.onclick = () => {
      if (confirm(`Delete day marker "${m.name}"?`)) {
        deleteDayMarker(key);
      }
    };
    
    list.appendChild(row);
  });
}

function deleteDayMarker(key) {
  if (adminData && adminData.columnMarkersConfig && adminData.columnMarkersConfig[key]) {
    delete adminData.columnMarkersConfig[key];
    saveAdmin();
    renderDayMarkers();
  }
}

element('addDayMarkerBtn').onclick = () => {
  const name = element('newMarkerName').value.trim();
  const color = element('newMarkerColor').value;
  const disable = element('newMarkerDisable').checked;
  
  if (!name) {
    alert('Name is required');
    return;
  }
  
  const key = name.toLowerCase().replace(/\s+/g, '-');
  
  if (adminData.columnMarkersConfig[key]) {
    alert(`A day marker with that name already exists`);
    return;
  }
  
  // Convert hex to rgba for background
  const hex = color;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const bgColor = `rgba(${r}, ${g}, ${b}, 0.2)`;
  
  // Darken for border
  const darkenAmount = 0.2;
  const borderR = Math.max(0, Math.round(r * (1 - darkenAmount)));
  const borderG = Math.max(0, Math.round(g * (1 - darkenAmount)));
  const borderB = Math.max(0, Math.round(b * (1 - darkenAmount)));
  const borderColor = `#${((1 << 24) + (borderR << 16) + (borderG << 8) + borderB).toString(16).slice(1)}`;
  
  adminData.columnMarkersConfig[key] = {
    name,
    shortForm: key,
    bgColor: bgColor,
    borderColor: borderColor,
    disableScheduling: disable
  };
  
  saveAdmin();
  renderDayMarkers();
  
  // Clear form
  element('newMarkerName').value = '';
  element('newMarkerColor').value = '#f1c40f';
  element('newMarkerDisable').checked = false;
};

/* ---------- Squads ---------- */
function renderSquads() {
  const list = element('adminSquadsList');
  if (!list) return;
  
  list.innerHTML = '';
  
  if (!adminData || !adminData.squads || adminData.squads.length === 0) {
    list.innerHTML = '<div class="no-items">No squads defined yet.</div>';
    return;
  }
  
  adminData.squads.forEach((s, idx) => {
    const li = document.createElement('li');
    li.className = 'squad-item';
    li.innerHTML = `
      <div class="squad-color" style="background:${s.color}"></div>
      <input value="${s.name}" data-idx="${idx}" class="squad-name-input">
      <input type="color" value="${s.color}" data-idx="${idx}" class="squad-color-input">
      <button class="control-btn delete" data-idx="${idx}">Delete</button>`;
    
    const nameInput = li.querySelector('.squad-name-input');
    nameInput.addEventListener('change', e => {
      adminData.squads[idx].name = e.target.value;
      saveAdmin();
    });
    
    const colorInput = li.querySelector('.squad-color-input');
    colorInput.addEventListener('input', e => {
      adminData.squads[idx].color = e.target.value;
      saveAdmin();
      renderSquads(); // Re-render to update colors
    });
    
    const deleteBtn = li.querySelector('button');
    deleteBtn.onclick = () => {
      if (confirm(`Delete squad "${adminData.squads[idx].name}"?`)) {
        adminData.squads.splice(idx, 1);
        saveAdmin();
        renderSquads();
      }
    };
    
    list.appendChild(li);
  });
}

element('addSquadBtn').onclick = () => {
  const name = element('newSquadName').value.trim();
  const color = element('newSquadColor').value;
  
  if (!name) {
    alert('Squad name is required');
    return;
  }
  
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const id = crypto.randomUUID ? crypto.randomUUID() : 'squad-' + Date.now();
  
  adminData.squads.push({ id, name, color, slug });
  saveAdmin();
  renderSquads();
  
  // Clear form
  element('newSquadName').value = '';
  element('newSquadColor').value = '#3498db';
};

/* ---------- Save Admin - Direct to File ---------- */
async function saveAdmin() {
  try {
    const response = await fetch(`${API_URL}/admin`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(adminData)
    });
    
    if (!response.ok) {
      throw new Error(`Save failed: ${response.status}`);
    }
    
    const data = await response.json();
    if (data.success) {
      console.log('Admin data saved successfully');
    }
  } catch (error) {
    console.error('Error saving admin data:', error);
    alert('Failed to save changes. Check console for details.');
  }
}

/* ---------- Export / Import ---------- */
element('exportDataBtn').onclick = () => {
  const blob = new Blob([JSON.stringify(adminData, null, 2)], { type: 'application/json' });
  const a = document.createElement('a'); 
  a.href = URL.createObjectURL(blob); 
  a.download = 'team_data.json'; 
  a.click();
};

element('importDataTrigger').onclick = () => element('importDataBtn').click();

element('importDataBtn').onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  
  if (!confirm('Importing will replace all current data. Continue?')) {
    return;
  }
  
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    
    await fetch(`${API_URL}/admin`, { 
      method: 'POST', 
      headers: { 'Content-Type': 'application/json' }, 
      body: JSON.stringify(data) 
    });
    
    location.reload();
  } catch (error) {
    console.error('Error importing data:', error);
    alert('Failed to import data. Make sure it\'s valid JSON.');
  }
};

/* ---------- Utils ---------- */
element('backToPortal').onclick = () => location.href = '/';
/* ---------- State ---------- */
let currentDate = new Date();
let allSquads = [];
let allParticipants = [];
let allSchedule = {};
let globalLabels = {};
let columnMarkersConfig = {};
let allLabels = {};
let allRoles = {};
let allColumnMarkers = {};

/* ---------- small helpers ---------- */
const element = id => document.getElementById(id);
const API = 'http://localhost:3000/api';

/* ---------- init ---------- */
document.addEventListener('DOMContentLoaded', async () => {
  try {
    // Load all team data
    const response = await fetch(`${API}/team`);
    if (!response.ok) throw new Error('Team data not found');
    const teamData = await response.json();
    
    allSquads = teamData.squads || [];
    allParticipants = teamData.participants || [];
    allSchedule = teamData.schedule || {};
    globalLabels = teamData.globalLabels || {};
    columnMarkersConfig = teamData.columnMarkersConfig || {};
    
    // ADD THESE LINES:
    allLabels = teamData.labels || {}; // This is keyed by squadId
    allRoles = teamData.roles || {}; // This is keyed by squadId
    allColumnMarkers = teamData.columnMarkers || {}; // This is keyed by squadId
    
    console.log('Team data loaded:', {
      squads: allSquads.length,
      participants: allParticipants.length,
      schedule: Object.keys(allSchedule).length,
      globalLabels: Object.keys(globalLabels).length,
      squadLabels: Object.keys(allLabels).length
    });
    
    // Render team calendar
    renderTeamCalendar();
    updateTeamReport();
    updateLegend();
    wireTeamHandlers();
    
  } catch (error) {
    console.error('Failed to load team data:', error);
    alert('Failed to load team view.');
  }
});

function renderTeamCalendar() {
  const tbl = element('scheduleTable'); 
  tbl.innerHTML = '';
  const y = currentDate.getFullYear(), m = currentDate.getMonth();
  const days = new Date(y, m + 1, 0).getDate();
  const today = new Date();
  const isCurrentMonth = y === today.getFullYear() && m === today.getMonth();
  
  element('currentMonth').textContent = `${currentDate.toLocaleString('default', { month: 'long' })} ${y}`;
  element('currentMonth').classList.toggle('current-day', isCurrentMonth);

  // Create header row
  const head = tbl.insertRow();
  head.innerHTML = '<th class="participant-cell">Team Members (All Squads)</th>' +
    Array.from({ length: days }, (_, d) => {
      const date = new Date(y, m, d + 1);
      const dayOfWeek = date.getDay();
      const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
      const isToday = today.getFullYear() === y && today.getMonth() === m && today.getDate() === (d + 1);
      
      let headerClass = 'day-header';
      if (isWeekend) headerClass += ' weekend';
      if (isToday) headerClass += ' today';
      
      return `<th class="${headerClass}">
                <div class="day-number">${d + 1}</div>
                <div>${date.toLocaleDateString('en', { weekday: 'short' })}</div>
              </th>`;
    }).join('');

  // Group participants by squad
  const squadsWithParticipants = allSquads.map(squad => ({
    ...squad,
    participants: allParticipants.filter(p => p.squadId === squad.id)
  })).filter(squad => squad.participants.length > 0);

  // Sort participants within each squad
  squadsWithParticipants.forEach(squad => {
    // Squad header row
    const squadRow = tbl.insertRow();
    const squadCell = squadRow.insertCell();
    squadCell.colSpan = days + 1;
    squadCell.className = 'squad-header-cell';
    squadCell.style.backgroundColor = squad.color + '20'; // Add transparency
    squadCell.style.borderLeft = `4px solid ${squad.color}`;
    squadCell.innerHTML = `
      <div style="display: flex; align-items: center; gap: 10px;">
        <div style="font-weight: bold; color: ${squad.color}">${squad.name}</div>
        <div style="font-size: 12px; color: #666;">${squad.participants.length} members</div>
        <button class="control-btn small" onclick="location.href='/squad/${squad.slug || squad.id}'">Go to Squad</button>
      </div>
    `;
    
    // Participant rows for this squad
    squad.participants.forEach(p => {
    console.log('Rendering participant:', p.name, 'id:', p.id, 'in squad:', squad.name, 'squadId:', squad.id);
      const row = tbl.insertRow();
      const role = p.role || 'default';
      
      // Participant cell
      const pc = row.insertCell(); 
      pc.className = 'participant-cell';
      pc.innerHTML = `
        <div class="member-info">
          <div class="member-name">${p.name}</div>
          <div class="member-squad" style="font-size: 11px; color: #666;">${squad.name}</div>
        </div>
      `;
      
      // Schedule cells
      for (let d = 1; d <= days; d++) {
        const date = new Date(y, m, d);
        const dayOfWeek = date.getDay();
        const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
        const dateKey = `${y}-${m + 1}-${d}`;
        
        const cell = row.insertCell(); 
        cell.className = 'schedule-cell';
        cell.dataset.participantId = p.id;
		cell.dataset.squadId = squad.id;
        cell.dataset.dateKey = dateKey;
        
        if (isWeekend) {
          cell.classList.add('weekend-cell');
        }
        
        // Check for scheduled label
		const scheduleKey = `${squad.id}-${p.id}-${dateKey}`;
		const labelCode = allSchedule[scheduleKey];

		if (labelCode) {
		  // First check global labels
		  let label = globalLabels[labelCode];
		  
		  // If not found in global, check squad-specific labels
		  if (!label && allLabels[squad.id]) {
			label = allLabels[squad.id][labelCode];
		  }
		  
		  if (label) {
			const labelSpan = document.createElement('span');
			labelSpan.className = `label label-${labelCode}`;
			labelSpan.textContent = labelCode;
			labelSpan.style.backgroundColor = label.color;
			labelSpan.title = label.name;
			cell.appendChild(labelSpan);
			cell.dataset.label = labelCode;
		  }
		}
		if (!isWeekend) {
			cell.addEventListener('click', (e) => showLabelSelector(e, cell));
			cell.addEventListener('wheel', (e) => {
			  if (e.ctrlKey) {
				e.preventDefault();
				cycleLabel(cell, e.deltaY < 0);
			  }
			});
		}
      }
    });
  });
}

function updateTeamReport() {
  const box = element('supportList');
  const today = new Date();
  const todayKey = `${today.getFullYear()}-${today.getMonth() + 1}-${today.getDate()}`;
  
  // Collect all trackable labels from all sources
  const trackableLabels = [];
  
  // Add global trackable labels
  Object.entries(globalLabels).forEach(([code, label]) => {
    if (label.trackable) {
      trackableLabels.push({ code, label, source: 'global' });
    }
  });
  
  // Add squad-specific trackable labels
  Object.entries(allLabels).forEach(([squadId, squadLabels]) => {
    Object.entries(squadLabels).forEach(([code, label]) => {
      if (label.trackable && !trackableLabels.some(tl => tl.code === code)) {
        trackableLabels.push({ code, label, source: squadId });
      }
    });
  });
  
  if (trackableLabels.length === 0) {
    box.innerHTML = '<div class="support-item">⚠️ No trackable labels configured</div>';
    return;
  }
  
  let html = '';
  
  trackableLabels.forEach(({ code, label, source }) => {
    const participantsWithLabel = allParticipants.filter(p => {
      // FIXED: Use the same key format as in schedule
      const scheduleKey = `${p.squadId}-${p.id}-${todayKey}`;
      return allSchedule[scheduleKey] === code;
    });
    
    if (participantsWithLabel.length > 0) {
      html += participantsWithLabel.map(p => {
        const squad = allSquads.find(s => s.id === p.squadId);
        return `<div class="support-item">✅ ${p.name} (${squad?.name}) is on ${label.name} today</div>`;
      }).join('');
    } else {
      html += `<div class="support-item">⚠️ No one is scheduled for ${label.name} today</div>`;
    }
  });
  
  box.innerHTML = html || '<div class="support-item">⚠️ No trackable activities scheduled for today</div>';
}

function updateLegend() {
  const box = element('legend');
  box.innerHTML = '';
  
  // Add global labels to legend
  Object.entries(globalLabels).forEach(([code, label]) => {
    const item = document.createElement('div');
    item.className = 'legend-item';
    item.innerHTML = `
      <div class="legend-color" style="background-color: ${label.color};"></div>
      <span>${code} - ${label.name} (Global)</span>
    `;
    box.appendChild(item);
  });
  
  // Add squad-specific labels to legend
  Object.entries(allLabels).forEach(([squadId, squadLabels]) => {
    const squad = allSquads.find(s => s.id === squadId);
    if (squad) {
      Object.entries(squadLabels).forEach(([code, label]) => {
        const item = document.createElement('div');
        item.className = 'legend-item';
        item.innerHTML = `
          <div class="legend-color" style="background-color: ${label.color};"></div>
          <span>${code} - ${label.name} (${squad.name})</span>
        `;
        box.appendChild(item);
      });
    }
  });
}

function wireTeamHandlers() {
  element('prevMonth').onclick = () => { 
    currentDate.setMonth(currentDate.getMonth() - 1); 
    renderTeamCalendar(); 
    updateTeamReport();
  };
  
  element('nextMonth').onclick = () => { 
    currentDate.setMonth(currentDate.getMonth() + 1); 
    renderTeamCalendar(); 
    updateTeamReport();
  };
  
  element('currentMonth').onclick = () => { 
    currentDate = new Date(); 
    renderTeamCalendar(); 
    updateTeamReport();
    showNotification('Jumped to current month', 'info', 1500);
  };
  
  element('backToPortal').onclick = () => location.href = '/';

  setupLabelSelector();
}

/* ---------- Label Selector Functions ---------- */
let labelSelectorTarget = null;

function setupLabelSelector() {
  document.addEventListener('click', (e) => {
    if (!element('labelSelector').contains(e.target) && !e.target.closest('.schedule-cell')) {
      hideLabelSelector();
    }
  });
}

function getLabelsForParticipant(participantId, squadId = null) {
  if (squadId) {
    const squadLabels = allLabels[squadId] || {};
    return { ...globalLabels, ...squadLabels };
  }
  // Fallback only if squadId not provided
  const participant = allParticipants.find(p => p.id == participantId);
  if (!participant) return globalLabels;
  const squadLabels = allLabels[participant.squadId] || {};
  return { ...globalLabels, ...squadLabels };
}

function updateLabelSelector(participantId, squadId) {
  const selector = element('labelSelector');
  selector.innerHTML = '';
  
  const labels = getLabelsForParticipant(participantId, squadId);
  
  console.log('DEBUG: updateLabelSelector for participant', participantId, 'labels:', Object.keys(labels));
  
  Object.entries(labels).forEach(([code, label]) => {
    const option = document.createElement('div');
    option.className = 'label-option';
    option.dataset.code = code;
    option.innerHTML = `
      <div class="label-color" style="background:${label.color}"></div>
      <span>${code} - ${label.name}</span>
    `;
    option.addEventListener('click', () => {
      const cell = labelSelectorTarget;
      if (cell) {
        setLabel(cell, code);
        hideLabelSelector();
      }
    });
    selector.appendChild(option);
  });
  
  // Add clear option
  const clearOption = document.createElement('div');
  clearOption.className = 'label-option clear-option';
  clearOption.innerHTML = `
    <div class="label-color" style="background:#95a5a6"></div>
    <span>Clear Label</span>
  `;
  clearOption.addEventListener('click', () => {
    const cell = labelSelectorTarget;
    if (cell) {
      clearLabel(cell);
      hideLabelSelector();
    }
  });
  selector.appendChild(clearOption);
}

function showLabelSelector(event, cell) {
  hideLabelSelector();
  
  labelSelectorTarget = cell;
  const participantId = cell.dataset.participantId;
  const squadId = cell.dataset.squadId;
  
  // Debug: show which participant we're dealing with
  //const participant = allParticipants.find(p => p.id == participantId);
  //console.log('DEBUG: showLabelSelector for', participant?.name, 'squadId:', participant?.squadId);
  
  updateLabelSelector(participantId, squadId);
  
  const selector = element('labelSelector');
  selector.style.display = 'block';
  
  const rect = cell.getBoundingClientRect();
  selector.style.left = `${rect.left + window.scrollX}px`;
  selector.style.top = `${rect.bottom + window.scrollY}px`;
  
  event.stopPropagation();
}

function hideLabelSelector() {
  element('labelSelector').style.display = 'none';
  labelSelectorTarget = null;
}

function setLabel(cell, labelCode) {
  const participantId = cell.dataset.participantId;
  const squadId = cell.dataset.squadId;  // Get squadId from cell
  const dateKey = cell.dataset.dateKey;
  
  // Find the participant checking BOTH id and squadId
  const participant = allParticipants.find(p => p.id == participantId && p.squadId == squadId);
  if (!participant) return;
  
  const scheduleKey = `${participant.squadId}-${participant.id}-${dateKey}`;
  
  const labels = getLabelsForParticipant(participantId);
  const label = labels[labelCode];
  if (!label) return;
  
  allSchedule[scheduleKey] = labelCode;
  
  // Update cell display
  cell.innerHTML = '';
  const labelSpan = document.createElement('span');
  labelSpan.className = `label label-${labelCode}`;
  labelSpan.textContent = labelCode;
  labelSpan.style.backgroundColor = label.color;
  labelSpan.title = label.name;
  cell.appendChild(labelSpan);
  cell.dataset.label = labelCode;
  
  // Save and update
  saveTeamSchedule();
  updateTeamReport();
  showNotification(`Set ${label.name}`, 'info', 1500);
}

function clearLabel(cell) {
  const participantId = cell.dataset.participantId;
  const squadId = cell.dataset.squadId;  // Get squadId from cell
  const dateKey = cell.dataset.dateKey;
  
  // Find the participant checking BOTH id and squadId
  const participant = allParticipants.find(p => p.id == participantId && p.squadId == squadId);
  if (!participant) return;
  
  const scheduleKey = `${participant.squadId}-${participant.id}-${dateKey}`;
  
  delete allSchedule[scheduleKey];
  
  // Update cell display
  cell.innerHTML = '';
  cell.dataset.label = '';
  
  // Save and update
  saveTeamSchedule();
  updateTeamReport();
  showNotification('Label cleared', 'info', 1500);
}

function cycleLabel(cell, reverse) {
  const participantId = cell.dataset.participantId;
  const squadId = cell.dataset.squadId;
  const labels = getLabelsForParticipant(participantId, squadId);
  const labelCodes = Object.keys(labels);
  
  if (labelCodes.length === 0) return;
  
  let currentLabel = cell.dataset.label;
  let currentIndex = labelCodes.indexOf(currentLabel);
  let nextIndex;
  
  if (reverse) {
    nextIndex = currentIndex <= 0 ? labelCodes.length - 1 : currentIndex - 1;
  } else {
    nextIndex = currentIndex === -1 ? 0 : (currentIndex + 1) % labelCodes.length;
  }
  
  setLabel(cell, labelCodes[nextIndex]);
}

function saveTeamSchedule() {
  console.log('DEBUG: Saving team schedule, entries:', Object.keys(allSchedule).length);
  console.log('Sample entries:', Object.entries(allSchedule).slice(0, 5));
  
  fetch(`${API}/team/schedule`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ schedule: allSchedule })
  })
  .then(response => response.json())
  .then(data => {
    if (data.success) {
      console.log('Team schedule saved');
    }
  })
  .catch(error => {
    console.error('Save error:', error);
    showNotification('Failed to save changes', 'error', 3000);
  });
}

function showNotification(message, type = 'info', duration = 3000) {
  const container = element('notificationContainer');
  if (!container) return;
  
  const notification = document.createElement('div');
  notification.className = `notification ${type}`;
  notification.textContent = message;
  container.appendChild(notification);
  
  setTimeout(() => notification.classList.add('fade-out'), duration - 400);
  setTimeout(() => notification.remove(), duration);
}

// Add CSS for team view
const style = document.createElement('style');
style.textContent = `
  .squad-header-cell {
    padding: 8px 12px !important;
    font-size: 14px;
    border-bottom: 2px solid #eee;
  }
  
  .member-squad {
    font-size: 11px;
    color: #666;
    margin-top: 2px;
  }
`;
document.head.appendChild(style);
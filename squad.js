/* ---------- State ---------- */
let currentSquadId = location.pathname.split('/')[2];   // slug
let currentDate  = new Date();
let squadData    = {};   // {squad, participants, schedule, labels, roles, ...}
let editingParticipantId = null;

/* ---------- small helpers ---------- */
const element = id => document.getElementById(id);
const API = 'http://localhost:3000/api';

/* ---------- init ---------- */
document.addEventListener('DOMContentLoaded', async () => {
	try {
	  // Always fetch fresh from server
	  const response = await fetch(`${API}/squad/${currentSquadId}`);
	  
	  if (!response.ok) {
		const text = await response.text();
		throw new Error('Squad not found');
	  }
	  
	  const data = await response.json();
	  
	  if (!data || !data.squad) {
		throw new Error('Invalid squad data received');
	  }
	  
	  squadData = data;
	  
	  // Initialize squad name and logo
	  element('squadNameDisplay').textContent = squadData.squad.name;
	  updateLogoDisplay();
	  initMissingData();
	  renderCalendar();
	  updateRoleDropdown();
	  updateReport();
	  updateLegend();
	  setupLabelSelector();
	  wireHandlers();
	  
	} catch (error) {
	  console.error('Failed to load squad:');
	  console.error('Error type:', typeof error);
	  console.error('Error value:', error);
	  if (error && error instanceof Error) {
		console.error('Error name:', error.name);
		console.error('Error message:', error.message);
		console.error('Error stack:', error.stack);
	  }
	  console.error('Current squad ID:', currentSquadId);
	  console.error('API URL:', `${API}/squad/${currentSquadId}`);
	  alert('Squad not found. Returning to portal.');
	  location.href = '/';
	}
});

function initMissingData() {
  if (!squadData.labels) squadData.labels = {};
  if (!squadData.roles) squadData.roles = {};
  // Ensure default role exists
  if (!squadData.roles.default) {
    squadData.roles.default = { name: 'DefaultRole', color: '#ecf0f1', cellColor: '#f8f9fa', order: 1 };
  }
  if (!squadData.columnMarkers) squadData.columnMarkers = {};
  if (!squadData.participants) squadData.participants = [];
  if (!squadData.schedule) squadData.schedule = {};
}

/* ---------- Calendar Rendering ---------- */
function renderCalendar() {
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
  head.innerHTML = '<th class="participant-cell">Team Members</th>' +
    Array.from({ length: days }, (_, d) => {
      const date = new Date(y, m, d + 1);
      const dayOfWeek = date.getDay();
      const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
      const isToday = today.getFullYear() === y && today.getMonth() === m && today.getDate() === (d + 1);
      const dateKey = `${y}-${m + 1}-${d + 1}`;
      const columnMarker = squadData.columnMarkers[dateKey];
      
      let headerClass = 'day-header';
      if (isWeekend) headerClass += ' weekend';
      if (isToday) headerClass += ' today';
      if (columnMarker) headerClass += ` column-${columnMarker.replace(/_/g, '-')}`;
      
      return `<th class="${headerClass}">
                <div class="day-number">${d + 1}</div>
                <div>${date.toLocaleDateString('en', { weekday: 'short' })}</div>
                <button class="column-marker-btn" title="Set day marker">↗</button>
              </th>`;
    }).join('');

  // Add click handlers to column marker buttons
  document.querySelectorAll('.column-marker-btn').forEach((btn, index) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const dateKey = `${y}-${m + 1}-${index + 1}`;
      showColumnOptions(e, dateKey);
    });
  });

  // Filter and sort participants
  const filteredParticipants = squadData.participants.filter(p => {
    if (!p.joinDate) return true;
    const joinDate = new Date(p.joinDate);
    const endDate = p.endDate ? new Date(p.endDate) : null;
    const firstDayOfMonth = new Date(y, m, 1);
    const lastDayOfMonth = new Date(y, m + 1, 0);
    
    return joinDate <= lastDayOfMonth && (!endDate || endDate >= firstDayOfMonth);
  });

  // Sort participants by role order then name
  const sortedParticipants = sortParticipants([...filteredParticipants]);

  // Create participant rows
  sortedParticipants.forEach(p => {
    const row = tbl.insertRow();
    const role = p.role || 'default';
    const roleInfo = squadData.roles[role] || squadData.roles.default;
    
    // Participant cell
    const pc = row.insertCell(); 
    pc.className = 'participant-cell';
    pc.style.backgroundColor = roleInfo.cellColor || '#f8f9fa';
    pc.style.color = getContrastColor(roleInfo.cellColor || '#f8f9fa');
    
    const roleBadgeClass = role.replace(/\s+/g, '-');
    pc.innerHTML = `
      <div class="member-info">
        <div class="member-name">${p.name} <span class="role-badge ${roleBadgeClass}">${roleInfo.name}</span></div>
      </div>
      <button class="participant-edit-btn" title="Edit member">✏️</button>
    `;
    
    // Style role badge
    const roleBadge = pc.querySelector('.role-badge');
    roleBadge.style.backgroundColor = roleInfo.color || '#ecf0f1';
    roleBadge.style.color = getContrastColor(roleInfo.color || '#ecf0f1');
    
    // Add edit button handler
    const editBtn = pc.querySelector('.participant-edit-btn');
    editBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      editParticipant(p.id);
    });
    
    pc.addEventListener('click', (e) => {
      if (e.target !== editBtn && !editBtn.contains(e.target)) {
        editParticipant(p.id);
      }
    });

    // Schedule cells
    for (let d = 1; d <= days; d++) {
      const date = new Date(y, m, d);
      const dayOfWeek = date.getDay();
      const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
      const dateKey = `${y}-${m + 1}-${d}`;
      const columnMarker = squadData.columnMarkers[dateKey];
      const columnMarkerConfig = columnMarker ? squadData.columnMarkersConfig[columnMarker] : null;
      const isDisabled = isWeekend || (columnMarkerConfig && columnMarkerConfig.disableScheduling);
      
      const cell = row.insertCell(); 
      cell.className = 'schedule-cell';
      cell.dataset.participantId = p.id;
      cell.dataset.dateKey = dateKey;
      
      // Apply cell styling
      if (roleInfo.cellColor) {
        cell.style.backgroundColor = roleInfo.cellColor;
      }
      
      if (columnMarker) {
        cell.classList.add(`column-${columnMarker.replace(/_/g, '-')}`);
        if (columnMarkerConfig) {
          cell.style.backgroundColor = columnMarkerConfig.bgColor || cell.style.backgroundColor;
          cell.style.borderLeft = `2px solid ${columnMarkerConfig.borderColor}`;
          cell.style.borderRight = `2px solid ${columnMarkerConfig.borderColor}`;
        }
      }
      
      if (isWeekend) {
        cell.classList.add('weekend-cell');
      }
      
      if (isDisabled) {
        cell.classList.add('disabled-cell');
      }
      
      // Check for scheduled label
	  const scheduleKey = `${squadData.squad.id}-${p.id}-${dateKey}`;
      const labelCode = squadData.schedule[scheduleKey];
      
      if (labelCode) {
        const label = squadData.labels[labelCode] || squadData.globalLabels[labelCode];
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
      
      // Add click handler for non-disabled cells
      if (!isDisabled) {
        cell.addEventListener('click', (e) => showLabelSelector(e, cell));
        cell.addEventListener('wheel', (e) => {
          if (e.ctrlKey) {
            e.preventDefault();
            cycleLabel(cell, e.deltaY < 0);
          }
        });
      } else {
        cell.addEventListener('click', () => {
          if (isWeekend) {
            showNotification('Cannot schedule on weekends', 'error', 2000);
          } else if (columnMarkerConfig && columnMarkerConfig.disableScheduling) {
            showNotification(`Cannot schedule on ${columnMarkerConfig.name}`, 'error', 2000);
          }
        });
      }
    }
  });
}

/* ---------- Event Handlers ---------- */
function wireHandlers() {
  // Navigation
  element('prevMonth').onclick = () => { 
    currentDate.setMonth(currentDate.getMonth() - 1); 
    renderCalendar(); 
    updateReport();
  };
  element('nextMonth').onclick = () => { 
    currentDate.setMonth(currentDate.getMonth() + 1); 
    renderCalendar(); 
    updateReport();
  };
  element('currentMonth').onclick = () => { 
    currentDate = new Date(); 
    renderCalendar(); 
    updateReport();
    showNotification('Jumped to current month', 'info', 1500);
  };

  // Top buttons
  element('addParticipant').onclick = showAddParticipantModal;
  element('optionsBtn').onclick = showOptionsModal;
  element('backToPortal').onclick = () => location.href = '/';
  
  // Squad management
  element('squadTitle').addEventListener('click', editSquadName);
  element('squadLogoContainer').addEventListener('click', showLogoUploadModal);
  
  // Instructions
  element('instructions').addEventListener('click', toggleInstructions);
  
  // Modal close handlers
  element('closeOptionsModal').onclick = element('closeOptionsBtn').onclick = () => 
    element('optionsModal').style.display = 'none';
  
  element('closeModal').onclick = element('cancelBtn').onclick = () => 
    element('participantModal').style.display = 'none';
  
  element('saveParticipantBtn').onclick = saveParticipant;
  
  element('closeEditModal').onclick = () => 
    element('editMembersModal').style.display = 'none';
  
  element('addNewMemberBtn').onclick = () => {
    element('editMembersModal').style.display = 'none';
    showAddParticipantModal();
  };
  
  element('closeLabelsModal').onclick = () => 
    element('manageLabelsModal').style.display = 'none';
  
  element('addLabelBtn').onclick = addNewLabel;
  
  element('closeColumnsModal').onclick = () => 
    element('manageColumnsModal').style.display = 'none';
  
  element('addColumnBtn').onclick = addNewColumnMarker;
  
  element('closeRolesModal').onclick = () => 
    element('manageRolesModal').style.display = 'none';
  
  element('addRoleBtn').onclick = addNewRole;
  
  element('closeLogoModal').onclick = element('cancelLogoBtn').onclick = () => 
    element('logoUploadModal').style.display = 'none';
  
  element('saveLogoBtn').onclick = saveLogo;
  element('logoFileInput').addEventListener('change', previewLogo);
  
  element('closeHelpModal').onclick = element('closeHelpBtn').onclick = () => 
    element('helpModal').style.display = 'none';
  
  // Options menu handlers
  element('manageMembersOption').onclick = () => {
    element('optionsModal').style.display = 'none';
    showEditMembersModal();
  };
  
  element('manageLabelsOption').onclick = () => {
    element('optionsModal').style.display = 'none';
    showManageLabelsModal();
  };
  
  element('manageColumnMarkersOption').onclick = () => {
    element('optionsModal').style.display = 'none';
    showManageColumnsModal();
  };
  
  element('manageRolesOption').onclick = () => {
    element('optionsModal').style.display = 'none';
    showManageRolesModal();
  };

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeAllModals();
    if (e.key === 'F1') { 
      e.preventDefault(); 
      showHelpModal(); 
    }
  });
}

/* ---------- Label Management ---------- */
function setupLabelSelector() {
  updateLabelSelector();
  
  document.addEventListener('click', (e) => {
    if (!element('labelSelector').contains(e.target) && !e.target.closest('.schedule-cell')) {
      hideLabelSelector();
    }
  });
}

function updateLabelSelector() {
  const selector = element('labelSelector');
  selector.innerHTML = '';
  
  const allLabels = { ...squadData.globalLabels, ...squadData.labels };
  
  Object.entries(allLabels).forEach(([code, label]) => {
    const option = document.createElement('div');
    option.className = 'label-option';
    option.dataset.code = code;
    option.innerHTML = `
      <div class="label-color" style="background:${label.color}"></div>
      <span>${code} - ${label.name}</span>
    `;
    option.addEventListener('click', () => {
      const cell = window.labelSelectorTarget;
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
    const cell = window.labelSelectorTarget;
    if (cell) {
      clearLabel(cell);
      hideLabelSelector();
    }
  });
  selector.appendChild(clearOption);
}

function showLabelSelector(event, cell) {
  hideLabelSelector();
  
  window.labelSelectorTarget = cell;
  const selector = element('labelSelector');
  selector.style.display = 'block';
  
  const rect = cell.getBoundingClientRect();
  selector.style.left = `${rect.left + window.scrollX}px`;
  selector.style.top = `${rect.bottom + window.scrollY}px`;
  
  event.stopPropagation();
}

function hideLabelSelector() {
  element('labelSelector').style.display = 'none';
  window.labelSelectorTarget = null;
}

function setLabel(cell, labelCode) {
  console.log('=== DEBUG: setLabel called ===');
  const participantId = cell.dataset.participantId;
  const dateKey = cell.dataset.dateKey;
  
  console.log('Cell data - participantId:', participantId, 'dateKey:', dateKey);
  console.log('Squad ID:', squadData.squad?.id);
  
  const scheduleKey = `${squadData.squad.id}-${participantId}-${dateKey}`;
  
  console.log('Created scheduleKey:', scheduleKey);
  
  const label = squadData.labels[labelCode] || squadData.globalLabels[labelCode];
  if (!label) {
    console.log('✗ Label not found:', labelCode);
    return;
  }
  
  console.log('Setting schedule key:', scheduleKey, 'to value:', labelCode);
  
  squadData.schedule[scheduleKey] = labelCode;
  
  // Rest of the function remains the same...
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
  saveToServer();
  updateReport();
  showNotification(`Set ${label.name}`, 'info', 1500);
}

function clearLabel(cell) {
  const participantId = cell.dataset.participantId;
  const dateKey = cell.dataset.dateKey;
  const scheduleKey = `${squadData.squad.id}-${participantId}-${dateKey}`;
  
  delete squadData.schedule[scheduleKey];
  
  // Update cell display
  cell.innerHTML = '';
  cell.dataset.label = '';
  
  // Save and update
  saveToServer();
  updateReport();
  showNotification('Label cleared', 'info', 1500);
}

function cycleLabel(cell, reverse) {
  const currentLabel = cell.dataset.label;
  const labelCodes = Object.keys({ ...squadData.globalLabels, ...squadData.labels });
  
  if (labelCodes.length === 0) return;
  
  let currentIndex = labelCodes.indexOf(currentLabel);
  let nextIndex;
  
  if (reverse) {
    nextIndex = currentIndex <= 0 ? labelCodes.length - 1 : currentIndex - 1;
  } else {
    nextIndex = currentIndex === -1 ? 0 : (currentIndex + 1) % labelCodes.length;
  }
  
  setLabel(cell, labelCodes[nextIndex]);
}

/* ---------- Column Marker Management ---------- */
function showColumnOptions(event, dateKey) {
  const options = element('columnOptions');
  options.innerHTML = '';
  
  Object.entries(squadData.columnMarkersConfig).forEach(([key, marker]) => {
    const option = document.createElement('div');
    option.className = 'column-option';
    option.innerHTML = `
      <div style="display:flex;align-items:center;gap:8px">
        <div class="column-preview" style="width:15px;height:15px;background:${marker.bgColor};border:2px solid ${marker.borderColor}"></div>
        <span>Mark Day as ${marker.name}</span>
      </div>
    `;
    option.addEventListener('click', () => {
      setColumnMarker(dateKey, key);
      options.style.display = 'none';
      showNotification(`Column marked as ${marker.name}`, 'info', 2000);
    });
    options.appendChild(option);
  });
  
  const clearOption = document.createElement('div');
  clearOption.className = 'column-option';
  clearOption.innerHTML = `
    <div style="display:flex;align-items:center;gap:8px">
      <div style="width:15px;height:15px;background:#f8f9fa;border:2px solid #ddd"></div>
      <span>Clear Day Marker</span>
    </div>
  `;
  clearOption.addEventListener('click', () => {
    setColumnMarker(dateKey, null);
    options.style.display = 'none';
    showNotification('Day marker cleared', 'info', 2000);
  });
  options.appendChild(clearOption);
  
  options.style.display = 'block';
  options.style.left = `${event.pageX}px`;
  options.style.top = `${event.pageY}px`;
  
  document.addEventListener('click', function closeOptions(e) {
    if (!options.contains(e.target)) {
      options.style.display = 'none';
      document.removeEventListener('click', closeOptions);
    }
  });
}

function setColumnMarker(dateKey, markerKey) {
  if (markerKey) {
    squadData.columnMarkers[dateKey] = markerKey;
  } else {
    delete squadData.columnMarkers[dateKey];
  }
  
  renderCalendar();
  updateLegend();
  saveToServer();
}

/* ---------- Participant Management ---------- */
function updateRoleDropdown() {
  const select = element('participantRole');
  select.innerHTML = '';
  
  const sortedRoles = Object.keys(squadData.roles).sort((a, b) => 
    (squadData.roles[a].order || 999) - (squadData.roles[b].order || 999)
  );
  
  sortedRoles.forEach(key => {
    const role = squadData.roles[key];
    const option = document.createElement('option');
    option.value = key;
    option.textContent = role.name;
    select.appendChild(option);
  });
}

function showAddParticipantModal() {
  editingParticipantId = null;
  element('modalTitle').textContent = 'Add Member';
  element('saveParticipantBtn').textContent = 'Add';
  element('participantName').value = '';
  element('joinDate').value = new Date().toISOString().split('T')[0];
  updateRoleDropdown();
  element('participantModal').style.display = 'flex';
  element('participantName').focus();
}

function editParticipant(id) {
  const p = squadData.participants.find(x => x.id === id);
  if (!p) return;
  
  editingParticipantId = id;
  element('modalTitle').textContent = 'Edit Member';
  element('saveParticipantBtn').textContent = 'Save';
  element('participantName').value = p.name;
  element('participantRole').value = p.role || 'default';
  element('joinDate').value = p.joinDate || new Date().toISOString().split('T')[0];
  updateRoleDropdown();
  element('participantModal').style.display = 'flex';
  element('participantName').focus();
}

function saveParticipant() {
  const name = element('participantName').value.trim();
  const role = element('participantRole').value;
  const joinDate = element('joinDate').value;
  
  if (!name) {
    showNotification('Name is required', 'error', 3000);
    return;
  }
  
  if (!joinDate) {
    showNotification('Join date is required', 'error', 3000);
    return;
  }
  
  if (editingParticipantId) {
    const participant = squadData.participants.find(p => p.id === editingParticipantId);
    if (participant) {
      participant.name = name;
      participant.role = role;
      participant.joinDate = joinDate;
      showNotification(`${name} updated`, 'info', 3000);
    }
  } else {
    const newId = squadData.participants.length > 0 
      ? Math.max(...squadData.participants.map(p => p.id)) + 1 
      : 1;
    
    squadData.participants.push({
      id: newId,
      name,
      role,
      joinDate,
      endDate: null
    });
    showNotification(`${name} added to team`, 'info', 3000);
  }
  
  element('participantModal').style.display = 'none';
  renderCalendar();
  saveToServer();
}

function sortParticipants(participantsList) {
  return participantsList.sort((a, b) => {
    const roleOrderA = squadData.roles[a.role] ? squadData.roles[a.role].order : 999;
    const roleOrderB = squadData.roles[b.role] ? squadData.roles[b.role].order : 999;
    
    if (roleOrderA !== roleOrderB) {
      return roleOrderA - roleOrderB;
    }
    
    return a.name.localeCompare(b.name);
  });
}

function showEditMembersModal() {
  const tbody = element('editMembersList');
  tbody.innerHTML = '';
  
  const sortedParticipants = sortParticipants([...squadData.participants]);
  
  sortedParticipants.forEach(p => {
    const tr = document.createElement('tr');
    tr.style.borderBottom = '1px solid #eee';
    
    const roleName = squadData.roles[p.role] ? squadData.roles[p.role].name : 'DefaultRole';
    
    tr.innerHTML = `
      <td style="padding:10px">${p.name}</td>
      <td style="padding:10px">${roleName}</td>
      <td style="padding:10px">${new Date(p.joinDate).toLocaleDateString()}</td>
      <td style="padding:10px">${p.endDate ? new Date(p.endDate).toLocaleDateString() : 'Active'}</td>
      <td style="padding:10px;text-align:center">
        <button class="control-btn" onclick="editParticipant(${p.id})">Edit</button>
        <button class="control-btn delete" onclick="deleteParticipant(${p.id})">${p.endDate ? 'Restore' : 'Delete'}</button>
      </td>
    `;
    
    tbody.appendChild(tr);
  });
  
  element('editMembersModal').style.display = 'flex';
}

function deleteParticipant(id) {
  const p = squadData.participants.find(x => x.id === id);
  if (!p) return;
  
  if (p.endDate) {
    // Restore participant
    p.endDate = null;
    showNotification(`${p.name} restored`, 'info', 3000);
  } else {
    // Show delete date modal
    const defaultEndDate = new Date(currentDate.getFullYear(), currentDate.getMonth(), 1);
    const defaultEndDateString = defaultEndDate.toISOString().split('T')[0];
    
    const modal = document.createElement('div');
    modal.className = 'modal';
    modal.style.display = 'flex';
    
    modal.innerHTML = `
      <div class="modal-content" style="min-width:400px">
        <button class="btn-close" onclick="this.closest('.modal').remove()">×</button>
        <h2 class="modal-title">Set End Date for ${p.name}</h2>
        <div class="form-group">
          <label>End Date:</label>
          <input type="date" id="deleteEndDate" class="form-control" value="${defaultEndDateString}">
          <small style="color:#666">Member will be removed from this date forward. Will remain visible in months before this date.</small>
        </div>
        <div class="modal-footer" style="margin-top:20px">
          <button class="btn-secondary" onclick="this.closest('.modal').remove()">Cancel</button>
          <button class="btn-primary" id="confirmDeleteDate" style="background:#e74c3c">Delete from Selected Date</button>
        </div>
      </div>
    `;
    
    document.body.appendChild(modal);
    
    const confirmBtn = modal.querySelector('#confirmDeleteDate');
    confirmBtn.addEventListener('click', () => {
      const endDate = modal.querySelector('#deleteEndDate').value;
      if (!endDate) {
        showNotification('Please select an end date', 'error', 3000);
        return;
      }
      
      p.endDate = endDate;
      
      // Remove future schedule entries
      Object.keys(squadData.schedule).forEach(key => {
        if (key.startsWith(`${squadData.squad.id}-${id}-`)) {
          const datePart = key.split('-').slice(1).join('-');
          const scheduleDate = new Date(datePart);
          const deleteDate = new Date(endDate);
          
          if (scheduleDate >= deleteDate) {
            delete squadData.schedule[key];
          }
        }
      });
      
      modal.remove();
      renderCalendar();
      saveToServer();
      showEditMembersModal();
      showNotification(`${p.name} will be removed from ${endDate} forward`, 'info', 3000);
    });
    
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.remove();
    });
  }
  
  renderCalendar();
  saveToServer();
}

/* ---------- Label Management Modal ---------- */
function showManageLabelsModal() {
  const list = element('labelsList');
  list.innerHTML = '';
  
  Object.entries(squadData.labels).forEach(([code, label]) => {
    const item = document.createElement('div');
    item.className = 'label-item';
    item.innerHTML = `
      <div class="label-item-details">
        <div>
          <span class="label-item-code">${code}</span>
          <span class="label-item-name">${label.name}</span>
        </div>
        <div class="color-input-wrapper">
          <input type="color" class="label-color-picker-native" value="${label.color}" data-code="${code}" style="display:none">
          <div class="color-preview label-color-preview" data-code="${code}" data-current-color="${label.color}" style="background-color:${label.color}; cursor:pointer; width:30px;height:30px; border:1px solid #ccc; display:inline-block"></div>
        </div>
        <div style="margin-top:10px">
          <label>
            <input type="checkbox" class="label-trackable-input" data-code="${code}" ${label.trackable ? 'checked' : ''}>
            Track in daily report
          </label>
        </div>
      </div>
      <div class="label-item-actions">
        <button class="control-btn edit edit-label-btn" data-code="${code}">Edit name</button>
        <button class="control-btn delete delete-label-btn" data-code="${code}">Delete</button>
      </div>
    `;
    list.appendChild(item);
  });
  
  // Add event listeners
  setTimeout(() => {
    document.querySelectorAll('.label-color-preview').forEach(preview => {
      preview.addEventListener('click', (e) => {
        e.stopPropagation();
        const code = preview.dataset.code;
        const currentColor = preview.dataset.currentColor || '#3498db';
        
        showColorPickerModal('Change Label Color', currentColor, (newColor) => {
          if (!squadData.labels[code]) return;
          squadData.labels[code].color = newColor;
          preview.style.backgroundColor = newColor;
          preview.dataset.currentColor = newColor;
          updateLabelSelector();
          updateLegend();
          renderCalendar();
          saveToServer();
          showNotification(`Updated ${squadData.labels[code].name} color`, 'info', 2000);
        });
      });
    });
    
    document.querySelectorAll('.edit-label-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const code = btn.dataset.code;
        const label = squadData.labels[code];
        if (label) {
          const newName = prompt(`Enter new name for ${code}:`, label.name);
          if (newName && newName.trim()) {
            updateLabelName(code, newName.trim());
          }
        }
      });
    });
    
    document.querySelectorAll('.delete-label-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const code = btn.dataset.code;
        const label = squadData.labels[code];
        if (label && confirm(`Delete label "${code} - ${label.name}"? This will also remove this label from all schedule cells.`)) {
          deleteLabel(code);
        }
      });
    });
    
    document.querySelectorAll('.label-trackable-input').forEach(input => {
      input.addEventListener('change', () => {
        const code = input.dataset.code;
        if (squadData.labels[code]) {
          squadData.labels[code].trackable = input.checked;
          updateReport();
          saveToServer();
          showNotification(`"${squadData.labels[code].name}" ${input.checked ? 'added to' : 'removed from'} daily report`, 'info', 2000);
        }
      });
    });
  }, 100);
  
  element('manageLabelsModal').style.display = 'flex';
}

function updateLabelName(code, name) {
  if (squadData.labels[code]) {
    squadData.labels[code].name = name;
    updateLabelSelector();
    updateLegend();
    renderCalendar();
    saveToServer();
    showNotification(`Updated name for ${code} to "${name}"`, 'info', 2000);
    showManageLabelsModal();
  }
}

function deleteLabel(code) {
  if (squadData.labels[code]) {
    const labelName = squadData.labels[code].name;
    delete squadData.labels[code];
    
    // Remove from schedule
    Object.keys(squadData.schedule).forEach(key => {
      if (squadData.schedule[key] === code) {
        delete squadData.schedule[key];
      }
    });
    
    updateLabelSelector();
    updateLegend();
    renderCalendar();
    saveToServer();
    showNotification(`Deleted label ${code} - ${labelName}`, 'info', 2000);
    showManageLabelsModal();
  }
}

function addNewLabel() {
  const code = element('newLabelCode').value.trim().toUpperCase();
  const name = element('newLabelName').value.trim();
  const color = element('newLabelColor').value;
  const trackable = element('newLabelTrackable').checked;
  
  if (!code || code.length < 2 || code.length > 3) {
    showNotification('Please enter a 2-3 letter code', 'error', 3000);
    return;
  }
  
  if (!name) {
    showNotification('Please enter a label name', 'error', 3000);
    return;
  }
  
  if (squadData.labels[code] || squadData.globalLabels[code]) {
    showNotification(`Label code "${code}" already exists`, 'error', 3000);
    return;
  }
  
  squadData.labels[code] = { name, color, trackable };
  
  // Clear form
  element('newLabelCode').value = '';
  element('newLabelName').value = '';
  element('newLabelColor').value = '#3498db';
  element('newLabelColorPreview').style.backgroundColor = '#3498db';
  element('newLabelTrackable').checked = false;
  
  updateLabelSelector();
  updateLegend();
  updateReport();
  saveToServer();
  showNotification(`Added new label: ${code} - ${name} ${trackable ? '(trackable)' : ''}`, 'info', 3000);
  showManageLabelsModal();
}

/* ---------- Role Management Modal ---------- */
function showManageRolesModal() {
  const list = element('rolesList');
  list.innerHTML = '';
  
  const sortedRoleKeys = Object.keys(squadData.roles).sort((a, b) => 
    (squadData.roles[a].order || 999) - (squadData.roles[b].order || 999)
  );
  
  sortedRoleKeys.forEach(roleKey => {
    const role = squadData.roles[roleKey];
    const item = document.createElement('div');
    item.className = 'role-item';
    item.innerHTML = `
      <div class="role-item-preview" style="background-color: ${role.color};"></div>
      <div class="role-item-details">
        <div class="role-item-name">${role.name}</div>
        <div class="role-item-key">Key: ${roleKey}</div>
        <div class="role-colors">
          <div class="color-input-group">
            <label>Role Color:</label>
            <div class="color-preview" style="background-color: ${role.cellColor}; cursor: pointer; padding: 10px; border: 1px solid #ddd; border-radius: 3px;" data-key="${roleKey}" data-current-color="${role.cellColor}"></div>
          </div>
        </div>
        <div style="margin-top: 10px;">
          <div class="form-group">
            <label>Display Name:</label>
            <input type="text" class="form-control form-control-sm role-name-input" data-key="${roleKey}" value="${role.name}">
          </div>
          <div class="form-group" style="display: flex; align-items: center; gap: 15px; margin-top: 10px;">
            <div>Display Order:</div>
            <div class="role-item-order">
              <button class="order-btn" data-key="${roleKey}" data-action="up" ${role.order === 1 ? 'disabled' : ''}>↑</button>
              <div class="order-number">${role.order}</div>
              <button class="order-btn" data-key="${roleKey}" data-action="down" ${role.order === sortedRoleKeys.length ? 'disabled' : ''}>↓</button>
            </div>
          </div>
        </div>
        <div style="margin-top: 10px;">
          <button class="control-btn delete delete-role-btn" data-key="${roleKey}" ${roleKey === 'default' ? 'disabled' : ''} style="padding: 5px 10px;">
            Delete this Role
          </button>
          ${roleKey === 'default' ? '<small style="color: #666; display: block; margin-top: 5px;">DefaultRole cannot be deleted</small>' : ''}
        </div>
      </div>
    `;
    list.appendChild(item);
  });
  
  // Add event listeners
  setTimeout(() => {
    document.querySelectorAll('.color-preview[data-key]').forEach(preview => {
      preview.addEventListener('click', (e) => {
        e.stopPropagation();
        const key = preview.dataset.key;
        const currentColor = preview.dataset.currentColor || preview.style.backgroundColor;
        
        showColorPickerModal('Change Role Color', currentColor, (newColor) => {
          if (squadData.roles[key]) {
            squadData.roles[key].cellColor = newColor;
            const roleColor = darkenColor(newColor, 0.2);
            squadData.roles[key].color = roleColor;
            
            preview.style.backgroundColor = newColor;
            preview.dataset.currentColor = newColor;
            
            preview.closest('.role-item').querySelector('.role-item-preview').style.backgroundColor = roleColor;
            
            updateRoleDropdown();
            renderCalendar();
            saveToServer();
            showNotification(`Updated ${squadData.roles[key].name} colors`, 'info', 2000);
          }
        });
      });
    });
    
    document.querySelectorAll('.role-name-input').forEach(input => {
      input.addEventListener('change', () => {
        const key = input.dataset.key;
        const value = input.value.trim();
        
        if (squadData.roles[key] && value) {
          squadData.roles[key].name = value;
          updateRoleDropdown();
          renderCalendar();
          saveToServer();
          showNotification(`Updated role name to "${value}"`, 'info', 2000);
        }
      });
    });
    
    document.querySelectorAll('.order-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.key;
        const action = btn.dataset.action;
        
        if (squadData.roles[key]) {
          const currentOrder = squadData.roles[key].order;
          
          if (action === 'up') {
            const roleToSwap = Object.keys(squadData.roles).find(k => squadData.roles[k].order === currentOrder - 1);
            if (roleToSwap) {
              squadData.roles[key].order = currentOrder - 1;
              squadData.roles[roleToSwap].order = currentOrder;
            }
          } else if (action === 'down') {
            const roleToSwap = Object.keys(squadData.roles).find(k => squadData.roles[k].order === currentOrder + 1);
            if (roleToSwap) {
              squadData.roles[key].order = currentOrder + 1;
              squadData.roles[roleToSwap].order = currentOrder;
            }
          }
          
          updateRoleDropdown();
          renderCalendar();
          saveToServer();
          showNotification(`Updated role order`, 'info', 2000);
          showManageRolesModal();
        }
      });
    });
    
    document.querySelectorAll('.delete-role-btn').forEach(btn => {
      if (!btn.disabled) {
        btn.addEventListener('click', () => {
          const key = btn.dataset.key;
          const role = squadData.roles[key];
          
          if (role && key !== 'default') {
            const membersUsingRole = squadData.participants.filter(p => p.role === key);
            
            if (membersUsingRole.length > 0) {
              showNotification(`Cannot delete role "${role.name}" because ${membersUsingRole.length} member(s) are using it. Change their roles first.`, 'error', 4000);
            } else {
              if (confirm(`Delete role "${role.name}"?`)) {
                deleteRole(key);
              }
            }
          }
        });
      }
    });
  }, 100);
  
  element('manageRolesModal').style.display = 'flex';
}

function addNewRole() {
  const name = element('newRoleName').value.trim();
  const cellColor = element('newRoleColor').value;
  
  if (!name) {
    showNotification('Please enter a display name', 'error', 3000);
    return;
  }
  
  const key = generateKey(name);
  
  if (squadData.roles[key]) {
    showNotification(`A role named "${squadData.roles[key].name}" already exists`, 'error');
    return;
  }
  
  const maxOrder = Math.max(...Object.values(squadData.roles).map(r => r.order || 0));
  const roleColor = darkenColor(cellColor, 0.2);
  
  squadData.roles[key] = {
    name,
    color: roleColor,
    cellColor: cellColor,
    order: maxOrder + 1
  };
  
  // Clear form
  element('newRoleName').value = '';
  element('newRoleColor').value = '#ecf0f1';
  
  updateRoleDropdown();
  renderCalendar();
  saveToServer();
  showNotification(`Added new role: ${name}`, 'info', 3000);
  showManageRolesModal();
}

function deleteRole(key) {
  if (squadData.roles[key] && key !== 'default') {
    const roleName = squadData.roles[key].name;
    delete squadData.roles[key];
    
    // Update participants with this role to default
    squadData.participants.forEach(p => {
      if (p.role === key) {
        p.role = 'default';
      }
    });
    
    updateRoleDropdown();
    renderCalendar();
    saveToServer();
    showNotification(`Deleted role: ${roleName}`, 'info', 2000);
    showManageRolesModal();
  }
}

/* ---------- Column Marker Management Modal ---------- */
function showManageColumnsModal() {
  const list = element('columnsList');
  list.innerHTML = '';
  
  Object.entries(squadData.columnMarkersConfig).forEach(([key, marker]) => {
    const item = document.createElement('div');
    item.className = 'column-marker-item';
    item.innerHTML = `
      <div class="column-marker-details">
        <div style="margin-top:10px">
          <label>Display name:</label>
          <input type="text" class="form-control column-name-input" data-key="${key}" value="${marker.name}">
        </div>
        <div class="color-input-group" style="margin-top: 8px;">
          <label>Marker color:</label>
          <div class="color-input-wrapper">
            <input type="color" class="column-color-native" value="${hexColor(marker.borderColor)}" data-key="${key}" style="display:none">
            <div class="color-preview column-color-preview" data-key="${key}" data-current-color="${hexColor(marker.borderColor)}" style="background:${hexColor(marker.borderColor)}; cursor:pointer;width:30px;height:30px; border:1px solid #ccc"></div>
          </div>
        </div>
        <div>
          <label>
            <input type="checkbox" class="column-disable-input" data-key="${key}" ${marker.disableScheduling ? 'checked' : ''}>
            Disable scheduling on this day
          </label>
        </div>
        <div style="margin-top:10px">
          <button class="control-btn delete delete-column-btn" data-key="${key}">Delete this day marker</button>
        </div>
      </div>
    `;
    list.appendChild(item);
  });
  
  // Add event listeners
  setTimeout(() => {
    document.querySelectorAll('.column-color-preview').forEach(preview => {
      preview.addEventListener('click', (e) => {
        e.stopPropagation();
        const key = preview.dataset.key;
        const current = preview.dataset.currentColor || '#3498db';
        
        showColorPickerModal('Change marker color', current, (chosen) => {
          if (!squadData.columnMarkersConfig[key]) return;
          
          const bg = rgbaColor(chosen);
          const border = darkenColor(chosen, 0.2);
          
          squadData.columnMarkersConfig[key].bgColor = bg;
          squadData.columnMarkersConfig[key].borderColor = border;
          
          preview.style.backgroundColor = chosen;
          preview.dataset.currentColor = chosen;
          
          renderCalendar();
          updateLegend();
          saveToServer();
          showNotification(`Updated ${squadData.columnMarkersConfig[key].name} color`, 'info', 2000);
        });
      });
    });
    
    document.querySelectorAll('.column-name-input').forEach(input => {
      input.addEventListener('change', () => {
        const key = input.dataset.key;
        const value = input.value.trim();
        
        if (squadData.columnMarkersConfig[key] && value) {
          squadData.columnMarkersConfig[key].name = value;
          updateLegend();
          saveToServer();
          showNotification(`Updated display name for ${key}`, 'info', 2000);
        }
      });
    });
    
    document.querySelectorAll('.column-disable-input').forEach(input => {
      input.addEventListener('change', () => {
        const key = input.dataset.key;
        
        if (squadData.columnMarkersConfig[key]) {
          squadData.columnMarkersConfig[key].disableScheduling = input.checked;
          renderCalendar();
          updateLegend();
          saveToServer();
          showNotification(`${squadData.columnMarkersConfig[key].name} scheduling ${input.checked ? 'disabled' : 'enabled'}`, 'info', 2000);
        }
      });
    });
    
    document.querySelectorAll('.delete-column-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.key;
        const marker = squadData.columnMarkersConfig[key];
        
        if (marker && confirm(`Delete day marker "${marker.name}"? This will also clear this marker from all schedule columns.`)) {
          deleteColumnMarker(key);
        }
      });
    });
  }, 100);
  
  element('manageColumnsModal').style.display = 'flex';
}

function addNewColumnMarker() {
  const name = element('newColumnName').value.trim();
  const color = element('newDayColor').value;
  const disable = element('newColumnDisableScheduling').checked;
  
  if (!name) {
    showNotification('Please enter a display name', 'error', 3000);
    return;
  }
  
  const key = generateKey(name);
  
  if (squadData.columnMarkersConfig[key]) {
    showNotification('A marker with that name already exists', 'error', 3000);
    return;
  }
  
  squadData.columnMarkersConfig[key] = {
    name,
    shortForm: key,
    bgColor: rgbaColor(color),
    borderColor: darkenColor(color, 0.2),
    disableScheduling: disable
  };
  
  // Clear form
  element('newColumnName').value = '';
  element('newDayColor').value = '#f1c40f';
  element('newColumnDisableScheduling').checked = false;
  
  renderCalendar();
  updateLegend();
  saveToServer();
  showNotification(`Added day marker: ${name}`, 'info', 3000);
  showManageColumnsModal();
}

function deleteColumnMarker(key) {
  if (squadData.columnMarkersConfig[key]) {
    const markerName = squadData.columnMarkersConfig[key].name;
    delete squadData.columnMarkersConfig[key];
    
    // Remove from day markers
    Object.keys(squadData.columnMarkers).forEach(dateKey => {
      if (squadData.columnMarkers[dateKey] === key) {
        delete squadData.columnMarkers[dateKey];
      }
    });
    
    renderCalendar();
    updateLegend();
    saveToServer();
    showNotification(`Deleted day marker: ${markerName}`, 'info', 2000);
    showManageColumnsModal();
  }
}

/* ---------- Squad Management ---------- */
function editSquadName() {
  if (document.querySelector('.squad-name-input')) return;
  
  const title = element('squadTitle');
  const display = element('squadNameDisplay');
  const input = document.createElement('input');
  
  input.type = 'text';
  input.value = squadData.squad.name;
  input.className = 'squad-name-input';
  input.maxLength = 30;
  
  display.style.display = 'none';
  title.insertBefore(input, display);
  title.classList.add('editing');
  
  input.focus();
  input.select();
  
  function saveNewName() {
    const newName = input.value.trim();
    if (newName && newName !== squadData.squad.name) {
      squadData.squad.name = newName;
      display.textContent = newName;
      
      // Save to server
      fetch(`${API}/admin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(squadData)
      });
      
      showNotification(`Squad name changed to "${newName}"`, 'info', 3000);
    }
    
    cleanup();
  }
  
  function cleanup() {
    title.removeChild(input);
    display.style.display = 'inline';
    title.classList.remove('editing');
  }
  
  input.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') saveNewName();
  });
  
  input.addEventListener('blur', saveNewName);
}

/* ---------- Logo Management ---------- */
function showLogoUploadModal() {
  element('logoPreview').src = '';
  element('logoPreview').style.display = 'none';
  element('logoFileInput').value = '';
  
  if (squadData.squad.logo) {
    element('logoPreview').src = squadData.squad.logo;
    element('logoPreview').style.display = 'block';
  }
  
  element('logoUploadModal').style.display = 'flex';
}

function previewLogo(event) {
  const file = event.target.files[0];
  if (!file) return;
  
  if (!file.type.match('image.*')) {
    showNotification('Please select an image file (PNG, JPG, etc.)', 'error', 3000);
    return;
  }
  
  if (file.size > 1024 * 1024) {
    showNotification('Image size should be less than 1MB', 'error', 3000);
    return;
  }
  
  const reader = new FileReader();
  reader.onload = (e) => {
    element('logoPreview').src = e.target.result;
    element('logoPreview').style.display = 'block';
  };
  reader.readAsDataURL(file);
}

function saveLogo() {
  const fileInput = element('logoFileInput');
  const file = fileInput.files[0];
  
  if (!file) {
    if (!squadData.squad.logo) {
      showNotification('Please select a logo image', 'error', 3000);
    }
    element('logoUploadModal').style.display = 'none';
    return;
  }
  
  const reader = new FileReader();
  reader.onload = (e) => {
    squadData.squad.logo = e.target.result;
    updateLogoDisplay();
    
    // Save to server
    fetch(`${API}/admin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(squadData)
    });
    
    element('logoUploadModal').style.display = 'none';
    showNotification('Squad logo updated!', 'info', 3000);
  };
  reader.readAsDataURL(file);
}

function updateLogoDisplay() {
  const container = element('squadLogoContainer');
  const placeholder = element('logoPlaceholder');
  
  if (squadData.squad.logo) {
    let logoImg = container.querySelector('img');
    if (!logoImg) {
      logoImg = document.createElement('img');
      logoImg.className = 'squad-logo';
      logoImg.alt = squadData.squad.name + ' Logo';
      container.innerHTML = '';
      container.appendChild(logoImg);
    }
    logoImg.src = squadData.squad.logo;
    placeholder.style.display = 'none';
    logoImg.style.display = 'block';
  } else {
    container.innerHTML = '';
    container.appendChild(placeholder);
    placeholder.style.display = 'flex';
  }
}

/* ---------- Report & Legend ---------- */
function updateReport() {
  const box = element('supportList');
  const today = new Date();
  const todayKey = `${today.getFullYear()}-${today.getMonth() + 1}-${today.getDate()}`;
  
  // Get trackable labels
  const trackableLabels = Object.entries({ ...squadData.globalLabels, ...squadData.labels })
    .filter(([code, label]) => label.trackable);
  
  if (trackableLabels.length === 0) {
    box.innerHTML = '<div class="support-item">⚠️ No trackable labels configured</div>';
    return;
  }
  
  let html = '';
  
  trackableLabels.forEach(([code, label]) => {
    const participantsWithLabel = squadData.participants.filter(p => {
      // FIXED: Use the same key format as in schedule
      const scheduleKey = `${squadData.squad.id}-${p.id}-${todayKey}`;
      return squadData.schedule[scheduleKey] === code;
    });
    
    if (participantsWithLabel.length > 0) {
      html += participantsWithLabel.map(p => 
        `<div class="support-item">✅ ${p.name} is on ${label.name} today</div>`
      ).join('');
    } else {
      html += `<div class="support-item">⚠️ No one is scheduled for ${label.name} today</div>`;
    }
  });
  
  box.innerHTML = html || '<div class="support-item">⚠️ No trackable activities scheduled for today</div>';
}

function updateLegend() {
  const box = element('legend');
  box.innerHTML = '';
  
  // Add labels to legend
  Object.entries({ ...squadData.globalLabels, ...squadData.labels }).forEach(([code, label]) => {
    const item = document.createElement('div');
    item.className = 'legend-item';
    item.innerHTML = `
      <div class="legend-color" style="background-color: ${label.color};"></div>
      <span>${code} - ${label.name}</span>
    `;
    box.appendChild(item);
  });
  
  // Add column markers to legend
  Object.entries(squadData.columnMarkersConfig).forEach(([key, marker]) => {
    const item = document.createElement('div');
    item.className = 'legend-item';
    item.innerHTML = `
      <div style="background-color: ${marker.bgColor}; width: 20px; height: 20px; border: 2px solid ${marker.borderColor};"></div>
      <span>${marker.name}${marker.disableScheduling ? ' (No scheduling)' : ''}</span>
    `;
    box.appendChild(item);
  });
}

/* ---------- Utility Functions ---------- */
function showNotification(message, type = 'info', duration = 3000) {
  const container = element('notificationContainer');
  const notification = document.createElement('div');
  notification.className = `notification ${type}`;
  notification.textContent = message;
  container.appendChild(notification);
  
  setTimeout(() => notification.classList.add('fade-out'), duration - 400);
  setTimeout(() => notification.remove(), duration);
}

function toggleInstructions() {
  element('instructions').classList.toggle('collapsed');
  element('instructions').classList.toggle('expanded');
}

function showOptionsModal() {
  element('optionsModal').style.display = 'flex';
}

function showHelpModal() {
  element('helpModal').style.display = 'flex';
}

function closeAllModals() {
  const modals = [
    'optionsModal', 'participantModal', 'editMembersModal', 
    'manageLabelsModal', 'manageColumnsModal', 'manageRolesModal', 
    'logoUploadModal', 'helpModal'
  ];
  modals.forEach(id => element(id).style.display = 'none');
  hideLabelSelector();
  element('columnOptions').style.display = 'none';
}

function saveToServer() {
  console.log('=== DEBUG: saveToServer called ===');
  console.log('Squad ID:', squadData.squad?.id);
  console.log('Schedule BEFORE filtering:', squadData.schedule);
  
  // Ensure all participants have the correct squadId
  squadData.participants.forEach(p => {
    p.squadId = squadData.squad.id;
  });
  
  // Fix the schedule key validation - handle UUID squad IDs
  const newSchedule = {};
  Object.entries(squadData.schedule).forEach(([key, value]) => {
    console.log('Processing schedule key:', key, 'value:', value);
    
    // Key format: UUID-participantId-date (UUID has 4 hyphens, making 5 parts)
    const parts = key.split('-');
    
    // For UUID format: xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx (8-4-4-4-12)
    // Total parts should be at least 7 (5 for UUID + participantId + date)
    if (parts.length >= 7) {
      // Reconstruct the UUID (first 5 parts)
      const squadId = parts.slice(0, 5).join('-');
      const participantId = parts[5];
      const datePart = parts.slice(6).join('-');
      
      console.log('Parsed - squadId:', squadId, 'participantId:', participantId, 'datePart:', datePart);
      console.log('Current squad ID:', squadData.squad.id);
      
      // Verify this participant belongs to this squad
      const participantExists = squadData.participants.some(p => p.id == participantId);
      console.log('Participant exists?', participantExists);
      
      if (squadId === squadData.squad.id && participantExists) {
        newSchedule[key] = value;
        console.log('✓ Key accepted:', key);
      } else {
        console.log('✗ Key rejected:', key);
      }
    } else {
      console.log('✗ Invalid key format:', key, 'parts:', parts.length);
    }
  });
  
  squadData.schedule = newSchedule;
  
  console.log('Schedule AFTER filtering:', squadData.schedule);
  
  // Send to server
  fetch(`${API}/admin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(squadData)
  })
  .then(response => response.json())
  .then(data => {
    if (data.success) {
      console.log('✓ Schedule saved successfully to server');
    } else {
      console.log('✗ Server returned error:', data);
    }
  })
  .catch(error => {
    console.error('✗ Save error:', error);
    showNotification('Failed to save changes', 'error', 3000);
  });
}

function getContrastColor(hexColor) {
  if (!hexColor || !hexColor.startsWith('#')) return '#000000';
  
  const r = parseInt(hexColor.slice(1, 3), 16);
  const g = parseInt(hexColor.slice(3, 5), 16);
  const b = parseInt(hexColor.slice(5, 7), 16);
  
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.5 ? '#000000' : '#ffffff';
}

function darkenColor(hexColor, amount = 0.2) {
  if (!hexColor || !hexColor.startsWith('#')) return hexColor;
  
  const r = Math.max(0, Math.round(parseInt(hexColor.slice(1, 3), 16) * (1 - amount)));
  const g = Math.max(0, Math.round(parseInt(hexColor.slice(3, 5), 16) * (1 - amount)));
  const b = Math.max(0, Math.round(parseInt(hexColor.slice(5, 7), 16) * (1 - amount)));
  
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

function rgbaColor(hexColor) {
  if (!hexColor || !hexColor.startsWith('#')) return hexColor;
  
  const r = parseInt(hexColor.slice(1, 3), 16);
  const g = parseInt(hexColor.slice(3, 5), 16);
  const b = parseInt(hexColor.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, 0.2)`;
}

function hexColor(rgbaColor) {
  if (!rgbaColor || !rgbaColor.startsWith('rgba')) return rgbaColor;
  
  const match = rgbaColor.match(/rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/);
  if (match) {
    const r = parseInt(match[1]);
    const g = parseInt(match[2]);
    const b = parseInt(match[3]);
    return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
  }
  return rgbaColor;
}

function showColorPickerModal(title, currentColor, callback) {
  const modal = document.createElement('div');
  modal.className = 'modal';
  modal.style.display = 'flex';
  
  modal.innerHTML = `
    <div class="modal-content" style="max-width:300px;text-align:center">
      <button class="btn-close" onclick="this.closest('.modal').remove()">×</button>
      <h3 style="margin-bottom:20px">${title}</h3>
      <input type="color" id="modalColorPicker" value="${currentColor}" style="width:100px;height:100px;border:none;border-radius:5px;cursor:pointer">
      <div style="margin-top:20px;display:flex;gap:10px;justify-content:center">
        <button class="btn-secondary" onclick="this.closest('.modal').remove()">Cancel</button>
        <button class="btn-primary" id="confirmColorSelection">OK</button>
      </div>
    </div>
  `;
  
  document.body.appendChild(modal);
  
  const confirmBtn = modal.querySelector('#confirmColorSelection');
  confirmBtn.addEventListener('click', () => {
    const newColor = modal.querySelector('#modalColorPicker').value;
    callback(newColor);
    modal.remove();
  });
  
  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.remove();
  });
}

function generateKey(displayName) {
  return displayName
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-');
}
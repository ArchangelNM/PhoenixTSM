/* global API_URL */
if (typeof API_URL === 'undefined') {
  var API_URL = 'http://localhost:3000/api';
}

/* ---------- Portal ---------- */
async function showPortal() {
  if (!el('squadList')) return;
  const list = el('squadList');
  list.innerHTML = '';
  
  try {
    const teams = await (await fetch(`${API_URL}/squads`, { cache: 'no-store' })).json();
    
    teams.forEach(s => {
      const li = document.createElement('li');
      li.className = 'squad-item';
      li.innerHTML = `<div class="squad-color" style="background:${s.color}"></div><span>${s.name}</span>`;
      li.onclick = () => location.href = `/squad/${s.slug || s.id}`;
      list.appendChild(li);
    });
  } catch (error) {
    console.error('Failed to load squads:', error);
  }
}

/* ---------- handlers ---------- */
if (el('teamViewBtn')) el('teamViewBtn').onclick = () => location.href = '/team';
if (el('manageTeamBtn')) el('manageTeamBtn').onclick = () => location.href = '/admin';

/* ---------- Utils ---------- */
function el(id) { return document.getElementById(id); }
function modal(body) {
  el('modalBody').innerHTML = body;
  el('modal').style.display = 'flex';
}
if (el('modalClose')) el('modalClose').onclick = () => el('modal').style.display = 'none';
window.addEventListener('pageshow', showPortal);
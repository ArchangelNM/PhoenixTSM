#!/usr/bin/env python3
from http.server import HTTPServer, BaseHTTPRequestHandler
import json, os, mimetypes
from urllib.parse import urlparse

TEAM_FILE = 'team_data.json'

# ---------- helpers ----------------------------------------------------------
def load_team():
    """Always read directly from file - no caching."""
    try:
        if not os.path.exists(TEAM_FILE):
            seed = {
                "teamName": "Murex Team",
                "squads": [],
                "participants": [],
                "schedule": {},
                "globalLabels": {
                    "DO": {"name": "Day Off", "color": "#e74c3c", "trackable": False},
                    "RT": {"name": "Reclaim Time Worked", "color": "#f39c12", "trackable": False},
                    "CL": {"name": "Call", "color": "#2ecc71", "trackable": False},
                    "OP": {"name": "Other Projects", "color": "#9b59b6", "trackable": False},
                    "MT": {"name": "Meeting/Training", "color": "#1abc9c", "trackable": False}
                },
                "columnMarkersConfig": {
                    "official-holiday": {"name": "Official Holiday", "shortForm": "HOL", "bgColor": "rgba(231, 76, 60, 0.2)", "borderColor": "#e74c3c", "disableScheduling": True},
                    "sprint": {"name": "Sprint Planning", "shortForm": "SPR", "bgColor": "rgba(241, 196, 15, 0.3)", "borderColor": "#f1c40f", "disableScheduling": False}
                },
                "roles": {},
                "labels": {},
                "columnMarkers": {}
            }
            with open(TEAM_FILE, 'w') as f:
                json.dump(seed, f, indent=2)
            return seed
        
        with open(TEAM_FILE, 'r') as f:
            return json.load(f)
    except Exception as e:
        print(f"Error loading team data: {e}")
        # Return empty structure on error
        return {
            "teamName": "Murex Team",
            "squads": [],
            "participants": [],
            "schedule": {},
            "globalLabels": {},
            "columnMarkersConfig": {},
            "roles": {},
            "labels": {},
            "columnMarkers": {}
        }

def save_team(data):
    """Write directly to file."""
    try:
        with open(TEAM_FILE, 'w') as f:
            json.dump(data, f, indent=2)
    except Exception as e:
        print(f"Error saving team data: {e}")

def squad_payload(team, squad_id):
    """Build unified squad response."""
    squad = next((s for s in team['squads'] if s['id'] == squad_id), None)
    if not squad:
        return None
    participants = [p for p in team['participants'] if p['squadId'] == squad_id]
    roles = team['roles'].get(squad_id, {})
    schedule = {k: v for k, v in team['schedule'].items()
            if k.startswith(tuple(f"{squad_id}-{p['id']}-" for p in participants))}
    labels = team.get('labels', {}).get(squad_id, {})
    column_markers = team.get('columnMarkers', {}).get(squad_id, {})
    
    return {
        "squad": squad,
        "participants": participants,
        "roles": roles,
        "schedule": schedule,
        "labels": labels,
        "columnMarkers": column_markers,
        "globalLabels": team['globalLabels'],
        "columnMarkersConfig": team['columnMarkersConfig']
    }

def serve_static(handler, path):
    path = path.lstrip('/')
    if path == '':
        path = 'index.html'
    local_path = os.path.join(os.getcwd(), path)
    if not os.path.abspath(local_path).startswith(os.getcwd()):
        handler.send_error(403, 'Forbidden')
        return True
    if not os.path.isfile(local_path):
        return False

    mime, _ = mimetypes.guess_type(local_path) or ('application/octet-stream', None)
    try:
        handler.send_response(200)
        handler.send_header('Content-Type', mime)
        handler.end_headers()
        with open(local_path, 'rb') as f:
            handler.wfile.write(f.read())
    except Exception as e:
        handler.send_error(500, str(e))
    return True

# ---------- request handler --------------------------------------------------
class Handler(BaseHTTPRequestHandler):
    def send_json(self, obj, status=200):
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.end_headers()
        self.wfile.write(json.dumps(obj).encode())

    def do_GET(self):  # THIS NEEDS TO BE INDENTED INSIDE THE CLASS
        path = urlparse(self.path).path
        # ALWAYS read from file on every request
        team = load_team()

        # API endpoints
        if path == '/api/squads':
            self.send_json(team.get('squads', []))
        elif path.startswith('/api/squad/'):
            ident = path.split('/')[-1]
            squad = (next((s for s in team['squads'] if s.get('slug') == ident), None) or
                     next((s for s in team['squads'] if s['id'] == ident), None))
            if squad:
                payload = squad_payload(team, squad['id'])
                self.send_json(payload)
            else:
                self.send_json({'error': 'Squad not found'}, 404)
        elif path == '/api/team':
            self.send_json(team)
        elif path == '/api/admin':  # ADD THIS LINE FOR ADMIN PAGE
            self.send_json(team)
        elif path == '/api/debug':
            self.send_json({
                "file_path": os.path.abspath(TEAM_FILE),
                "file_exists": os.path.exists(TEAM_FILE),
                "squads": len(team.get('squads', [])),
                "participants": len(team.get('participants', []))
            })

        # static assets
        elif '.' in path:
            if not serve_static(self, path.lstrip('/')):
                self.send_json({'error': 'Not found'}, 404)

        # SPA pages
        else:
            file = {'/': 'index.html', '/admin': 'admin.html', '/team': 'team.html'}.get(path)
            if file is None and path.startswith('/squad/'):
                file = 'squad.html'
            if file and os.path.isfile(os.path.join(os.getcwd(), file)):
                self.send_response(200)
                self.send_header('Content-Type', 'text/html')
                self.end_headers()
                with open(file, 'rb') as f:
                    self.wfile.write(f.read())
            else:
                self.send_json({'error': 'Not found'}, 404)

    def do_POST(self):  # THIS ALSO NEEDS TO BE INDENTED INSIDE THE CLASS
        length = int(self.headers['Content-Length'])
        body = json.loads(self.rfile.read(length))
        path = urlparse(self.path).path
        
        # ALWAYS read from file first
        team = load_team()
        
        if path.startswith('/api/squad/') and path.endswith('/schedule'):
            squad_id = path.split('/')[3]
            team['schedule'].update(body['schedule'])
            save_team(team)
            self.send_json({'success': True})
        elif path == '/api/team/schedule':
            print(f"\n=== DEBUG: Team schedule update ===")
            print(f"Received {len(body['schedule'])} schedule entries")
            print(f"First 5 keys received: {list(body['schedule'].keys())[:5]}")
            print(f"Current team has {len(team.get('schedule', {}))} schedule entries")
            print(f"First 5 keys in team: {list(team.get('schedule', {}).keys())[:5]}")
            
            # Check if we're missing any keys
            received_keys = set(body['schedule'].keys())
            existing_keys = set(team.get('schedule', {}).keys())
            missing_in_request = existing_keys - received_keys
            print(f"Keys in team but not in request: {len(missing_in_request)}")
            if missing_in_request:
                print(f"Sample missing keys: {list(missing_in_request)[:5]}")
            
            # Replace the entire schedule
            team['schedule'] = body['schedule']
            
            save_team(team)
            print(f"After save, team has {len(team['schedule'])} schedule entries")
            self.send_json({'success': True})
        elif path == '/api/admin':
            # Add detailed debugging here
            print(f"\n=== DEBUG: Received POST to /api/admin ===")
            print(f"Full body keys: {list(body.keys())}")
            
            if 'schedule' in body:
                print(f"\nSchedule entries received: {len(body['schedule'])}")
                for key, value in body['schedule'].items():
                    print(f"  {key}: {value}")
            else:
                print("No 'schedule' key in body")
            
            # Also check what's in the squad data
            if 'squad' in body and body['squad']:
                print(f"\nSquad data: ID={body['squad'].get('id')}, Name={body['squad'].get('name')}")
                
            print(f"Current team schedule entries before update: {len(team.get('schedule', {}))}")
            print("=" * 60)
            
            # Handle admin updates (global settings and squads)
            # Update global labels if present
            if 'globalLabels' in body:
                team['globalLabels'] = body['globalLabels']
            
            # Update column markers config if present
            if 'columnMarkersConfig' in body:
                team['columnMarkersConfig'] = body['columnMarkersConfig']
            
            # Update squads if present
            if 'squads' in body:
                team['squads'] = body['squads']

            if 'schedule' not in team:
                team['schedule'] = {}
            
            # Handle squad-specific updates if squad ID is provided
            squad_id = body.get('squad', {}).get('id')
            
            if squad_id:
                # Update or create squad
                squad_index = next((i for i, s in enumerate(team['squads']) 
                                  if s['id'] == squad_id), -1)
                if squad_index >= 0:
                    team['squads'][squad_index] = body['squad']
                else:
                    team['squads'].append(body['squad'])
                
                # Update participants with squadId
                for participant in body.get('participants', []):
                    participant['squadId'] = squad_id
                    # Find and update or add participant
                    existing_index = next((i for i, p in enumerate(team['participants']) 
                                         if p['id'] == participant['id'] and p.get('squadId') == squad_id), -1)
                    if existing_index >= 0:
                        team['participants'][existing_index] = participant
                    else:
                        team['participants'].append(participant)
                
                # Update squad-specific data
                if 'roles' not in team:
                    team['roles'] = {}
                if body.get('roles'):
                    team['roles'][squad_id] = body['roles']
                
                if 'labels' not in team:
                    team['labels'] = {}
                if body.get('labels'):
                    team['labels'][squad_id] = body['labels']
                
                if 'columnMarkers' not in team:
                    team['columnMarkers'] = {}
                if body.get('columnMarkers'):
                    team['columnMarkers'][squad_id] = body['columnMarkers']
                
                # Update schedule for this squad
                # First, remove all existing schedule entries for this squad
                keys_to_remove = []
                for key in team.get('schedule', {}):
                    if key.startswith(f"{squad_id}-"):
                        keys_to_remove.append(key)

                for key in keys_to_remove:
                    del team['schedule'][key]

                # Then, add the new schedule entries from the request
                for key, value in body.get('schedule', {}).items():
                    team['schedule'][key] = value
            
            # ALWAYS write back to file
            save_team(team)
            print(f"After saving, team schedule now has {len(team['schedule'])} entries")
            self.send_json({'success': True})
        else:
            self.send_json({'error': 'Invalid endpoint'}, 400)

# ---------- run --------------------------------------------------------------
def run():
    print('Server on http://localhost:3000')
    print(f'Team data file: {os.path.abspath(TEAM_FILE)}')
    HTTPServer(('localhost', 3000), Handler).serve_forever()

if __name__ == '__main__':
    run()
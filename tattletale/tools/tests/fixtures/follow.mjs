// Synthetic fixtures for "Closed, and still there": invented TST plates, made-up points on a real street, and rows
// written by hand in the shape of NYC Open Data's 311 Service Requests (erm2-nwe9). No real complaint, plate or person.
// The closing texts are the city's standard wordings (they appear on tens of thousands of public rows).
export const SPOT = { lat: 40.72260, lon: -73.99820 }; // Broadway at Spring St, Manhattan
export const SENT = '2026-11-20T15:00:05.000Z'; // 10:00:05 in New York

export const WORDS = {
  gone: 'The New York City Police Department responded to the complaint and observed no criminal violation upon their arrival. If the problem persists, please contact 311 to create another complaint.',
  // the same closing in the longer standard wording seen live on 2026-12-15 (434 characters)
  goneLong: 'The New York City Police Department responded to the complaint and observed no criminal violation upon their arrival. If the problem persists, please contact 311 to create another complaint. If possible, provide contact information so responding officers may reach out to you for more details. We count on New Yorkers like yourself to maintain a safe City, so please let us know if you see other conditions that require our attention.',
  noEvidence: 'The New York City Police Department responded to the complaint and with the information available observed no evidence of a criminal violation at that time.',
  noAction: 'The New York City Police Department responded to the complaint and their investigation determined that police action was not necessary.',
  corrected: 'The New York City Police Department responded to the complaint and their investigation determined that no criminal violation existed. The condition was corrected without the need to issue a summons or effect an arrest.',
  summons: 'The New York City Police Department responded to the complaint and their investigation determined that a violation of law occurred. Police issued a summons in response to the complaint.',
  reviewed: 'The Police Department reviewed your complaint and provided additional information below.',
  agency: 'Your complaint has been received but does not fall under the jurisdiction of the New York City Police Department.',
};

// one city row; over: fields to change
export function row(over = {}) {
  return {
    unique_key: '61234567', created_date: '2026-11-20T10:03:12.000', closed_date: '2026-11-20T10:41:00.000', status: 'Closed',
    complaint_type: 'Illegal Parking', descriptor: 'Blocked Bike Lane', descriptor_2: '', resolution_description: WORDS.gone,
    resolution_action_updated_date: '2026-11-20T10:41:05.000', police_precinct: 'Precinct 5', incident_address: '520 BROADWAY',
    cross_street_1: 'SPRING STREET', cross_street_2: 'BROOME STREET', latitude: '40.72262', longitude: '-73.99818', ...over,
  };
}
export const openRow = (over = {}) => row({ closed_date: undefined, status: 'In Progress', resolution_description: undefined, resolution_action_updated_date: undefined, ...over });
// another illegal-parking complaint on the next block, logged later: makes the search ambiguous
export const otherRow = (over = {}) => row({ unique_key: '61234601', created_date: '2026-11-20T12:15:00.000', closed_date: '2026-11-20T12:20:00.000', descriptor: 'Blocked Hydrant', incident_address: '540 BROADWAY', latitude: '40.72355', longitude: '-73.99760', ...over });

export function report(over = {}) {
  return {
    id: 'f' + Math.random().toString(36).slice(2, 10), kind: 'parking', violation: 'bike_lane',
    createdAt: '2026-11-20T14:59:50.000Z', observedAt: '2026-11-20T09:59:48', sentAt: SENT,
    plate: 'TST1234', plateState: 'NY', lat: SPOT.lat, lon: SPOT.lon, acc: 8, locSource: 'current',
    houseNumber: '520', street: 'BROADWAY', borough: 'MANHATTAN', crossFrom: 'SPRING ST', crossTo: 'BROOME ST', where: 'front',
    status: 'texted', channel: 'sms', ref: '311-12345678', outcome: 'Waiting', thumb: '', notes: '', photoKept: true,
    ...over,
  };
}
// a later look at the spot: 23 minutes after the 10:41 closing, 6 m away, same plate, camera time, clock checked
export function look(over = {}) {
  return {
    at: '2026-11-20T16:04:00.000Z', phoneAt: '2026-11-20T16:04:09.000Z', exifAt: '2026-11-20T16:04:00.000Z', timeSource: 'exif',
    lat: 40.72265, lon: -73.99822, acc: 6, locSource: 'exif', plate: 'TST1234', plateSure: true, seen: 'there',
    clock: { offsetMs: 800, rttMs: 140, at: '2026-11-20T16:04:10.000Z', via: 'HEAD Date header' },
    thumb: '', photo: '', ...over,
  };
}
// hours after the send, as an ISO time
export const after = h => new Date(Date.parse(SENT) + h * 3600e3).toISOString();

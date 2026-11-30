// Synthetic fixtures only: invented plates in the NY ABC1234 form starting TST, made-up points on real streets,
// hand-written SODA rows. No real photos, no real complaints.
export const BROADWAY = { lat: 40.72260, lon: -73.99820 }; // a point used as "where the reporter stood"

export function report(over = {}) {
  return {
    id: 'r' + Math.random().toString(36).slice(2, 10), kind: 'parking', violation: 'bike_lane',
    createdAt: '2026-11-20T15:00:00.000Z', observedAt: '2026-11-20T10:00:00', sentAt: '2026-11-20T15:00:05.000Z',
    plate: 'TST1234', plateState: 'NY', lat: BROADWAY.lat, lon: BROADWAY.lon,
    houseNumber: '520', street: 'BROADWAY', borough: 'MANHATTAN', crossFrom: 'SPRING ST', crossTo: 'BROOME ST', where: 'front',
    status: 'opened', channel: 'sms', ref: '', outcome: 'Waiting', thumb: '', notes: '', photoKept: false,
    ...over,
  };
}

// two canned rows shaped like NYC Open Data's 311 Service Requests (erm2-nwe9), written by hand
export const SODA_ROWS = {
  sameAsSent: {
    unique_key: '61234567', created_date: '2026-11-20T10:01:12.000', closed_date: '2026-11-20T10:04:40.000', status: 'Closed',
    complaint_type: 'Illegal Parking', descriptor: 'Blocked Bike Lane',
    resolution_description: 'The Police Department responded to the complaint and with the information available observed no evidence of the violation at that time.',
    police_precinct: 'PRECINCT 5', incident_address: '520 BROADWAY', cross_street_1: 'SPRING STREET', cross_street_2: 'BROOME STREET',
    latitude: '40.72262', longitude: '-73.99818',
  },
  filedDifferently: {
    unique_key: '61234568', created_date: '2026-11-20T10:01:12.000', closed_date: '2026-11-20T12:30:00.000', status: 'Closed',
    complaint_type: 'Illegal Parking', descriptor: 'Posted Parking Sign Violation',
    resolution_description: 'The Police Department issued a summons in response to the complaint.',
    police_precinct: 'PRECINCT 1', incident_address: '80 CENTRE STREET', cross_street_1: 'WORTH STREET', cross_street_2: 'PEARL STREET',
    latitude: '40.71560', longitude: '-74.00210',
  },
};

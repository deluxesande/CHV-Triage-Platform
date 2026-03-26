import { useEffect, useState } from 'react';
import { collection, query, orderBy, onSnapshot, limit } from 'firebase/firestore';
import { db } from '../firebase';

interface TriageRecord {
  id: string;
  patientAgeMonths: number;
  temperature: number;
  breathingRate: number;
  durationDays: number;
  symptoms: string[];
  visionMalnutritionFlag: boolean;
  triageLevel: string;
  primarySuspect: string;
  confidenceScore: number;
  chvActionRequired: string;
  outbreakAlertFlag: boolean;
  chvId: string;
  district: string;
  timestamp: any;
}

export default function Dashboard() {
  const [records, setRecords] = useState<TriageRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const q = query(
      collection(db, 'triage_records'),
      orderBy('timestamp', 'desc'),
      limit(100)
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as TriageRecord[];
      setRecords(data);
      setLoading(false);
    }, (error) => {
      console.error("Error fetching triage records:", error);
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  if (loading) {
    return <div className="text-center py-12 text-gray-500">Loading dashboard data...</div>;
  }

  const criticalCases = records.filter(r => r.triageLevel === 'CRITICAL').length;
  const outbreakAlerts = records.filter(r => r.outbreakAlertFlag).length;
  const malariaCases = records.filter(r => r.primarySuspect === 'Malaria').length;
  const pneumoniaCases = records.filter(r => r.primarySuspect === 'Pneumonia').length;
  const malnutritionCases = records.filter(r => r.primarySuspect === 'Malnutrition').length;

  // Cluster detection logic
  const clusters: Record<string, number> = {};
  records.forEach(r => {
    const key = `${r.district}-${r.primarySuspect}`;
    clusters[key] = (clusters[key] || 0) + 1;
  });
  const activeClusters = Object.entries(clusters)
    .filter(([_, count]) => count >= 3)
    .map(([key, count]) => {
      const [district, suspect] = key.split('-');
      return { district, suspect, count };
    });

  return (
    <div className="max-w-6xl mx-auto space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-gray-900 mb-2">MoH Outbreak Dashboard</h1>
        <p className="text-gray-500">Real-time monitoring of clinical triage records across districts.</p>
      </div>

      {activeClusters.length > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-6 shadow-sm">
          <h2 className="text-lg font-bold text-red-900 mb-3">🚨 Active Cluster Alerts</h2>
          <div className="space-y-2">
            {activeClusters.map((cluster, idx) => (
              <div key={idx} className="flex items-center text-red-800 bg-white px-4 py-3 rounded-lg border border-red-100">
                <span className="font-semibold mr-2">{cluster.district}:</span>
                <span>{cluster.count} recent cases of {cluster.suspect} detected. Immediate intervention recommended.</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm">
          <p className="text-sm font-medium text-gray-500 mb-1">Total Records (Last 100)</p>
          <p className="text-3xl font-bold text-gray-900">{records.length}</p>
        </div>
        <div className="bg-red-50 p-6 rounded-xl border border-red-100 shadow-sm">
          <p className="text-sm font-medium text-red-600 mb-1">Critical Cases</p>
          <p className="text-3xl font-bold text-red-900">{criticalCases}</p>
        </div>
        <div className="bg-orange-50 p-6 rounded-xl border border-orange-100 shadow-sm">
          <p className="text-sm font-medium text-orange-600 mb-1">Outbreak Alerts</p>
          <p className="text-3xl font-bold text-orange-900">{outbreakAlerts}</p>
        </div>
        <div className="bg-blue-50 p-6 rounded-xl border border-blue-100 shadow-sm">
          <p className="text-sm font-medium text-blue-600 mb-1">Malaria Suspects</p>
          <p className="text-3xl font-bold text-blue-900">{malariaCases}</p>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-200 bg-gray-50">
          <h2 className="text-lg font-semibold text-gray-900">Recent Triage Logs</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Time</th>
                <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">District</th>
                <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Suspect</th>
                <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Triage Level</th>
                <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Alert</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {records.map((record) => (
                <tr key={record.id} className="hover:bg-gray-50">
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    {record.timestamp ? new Date(record.timestamp.toDate()).toLocaleString() : 'Just now'}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                    {record.district}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                    {record.primarySuspect}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${
                      record.triageLevel === 'CRITICAL' ? 'bg-red-100 text-red-800' :
                      record.triageLevel === 'MODERATE' ? 'bg-yellow-100 text-yellow-800' :
                      'bg-green-100 text-green-800'
                    }`}>
                      {record.triageLevel}
                    </span>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                    {record.outbreakAlertFlag ? (
                      <span className="text-orange-600 font-bold">YES</span>
                    ) : (
                      <span className="text-gray-400">No</span>
                    )}
                  </td>
                </tr>
              ))}
              {records.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-gray-500">
                    No triage records found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

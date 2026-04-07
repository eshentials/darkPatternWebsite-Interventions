import React from 'react';
import { useLocation } from 'react-router-dom';
import { useSensor } from '../context/SensorContext';

const taskFromPathname = (pathname) => {
  if (pathname.startsWith('/cart')) return 'T2';
  if (pathname.startsWith('/subscription')) return 'T3';
  if (pathname.startsWith('/products') || pathname.startsWith('/product')) return 'T1';
  return 'T1';
};

const buildMockPayload = (taskId) => ({
  taskId,
  source: 'manual-test',
  aoiType: 'deceptive',
  aoiId: `${taskId}-manual`,
  gazeFixationMs: 1850,
  gazeReturns: 3,
  resistantInspectionMs: 400,
  pupilDelta: 0.24,
  heartRateDeltaBpm: 10,
  hrvDropRatio: 0.18,
});

const clearPayload = (taskId) => ({
  taskId,
  source: 'manual-test',
  aoiType: 'neutral',
  aoiId: `${taskId}-manual`,
  gazeFixationMs: 0,
  gazeReturns: 0,
  resistantInspectionMs: 1200,
  pupilDelta: 0,
  heartRateDeltaBpm: 0,
  hrvDropRatio: 0,
});

const SensorMonitor = () => {
  const location = useLocation();
  const { sensorState, connectionStatus, getSensorAssessment, submitSensorSample } = useSensor();

  const searchParams = new URLSearchParams(location.search);
  const isVisible = searchParams.get('monitor') === '1' || localStorage.getItem('dpri_sensor_monitor') === 'true';

  if (!isVisible) return null;

  const taskId = sensorState.taskId || taskFromPathname(location.pathname);
  const assessment = getSensorAssessment(taskId);

  return (
    <aside className="fixed bottom-4 right-4 z-[90] w-[320px] rounded-xl border border-borderSoft bg-white p-4 shadow-xl">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-textMain">Sensor Monitor</h2>
          <p className="text-xs text-textMuted">Status: {connectionStatus}</p>
        </div>
        <span className="rounded-full bg-accentLight px-2 py-1 text-xs text-primary">{taskId}</span>
      </div>

      <div className="space-y-2 text-xs text-textBody">
        <p>AOI: {sensorState.aoiType || 'n/a'} {sensorState.aoiId ? `(${sensorState.aoiId})` : ''}</p>
        <p>Fixation on deceptive element: {sensorState.gazeFixationMs ?? 0} ms</p>
        <p>Repeated gaze returns: {sensorState.gazeReturns ?? 0}</p>
        <p>Resistant info inspection: {sensorState.resistantInspectionMs ?? 0} ms</p>
        <p>Pupil delta: {sensorState.pupilDelta ?? 'n/a'}</p>
        <p>Heart-rate delta: {sensorState.heartRateDeltaBpm ?? 'n/a'} bpm</p>
        <p>HRV drop ratio: {sensorState.hrvDropRatio ?? 'n/a'}</p>
      </div>

      <div className="mt-3 rounded-lg bg-bgAlt p-3 text-xs text-textBody">
        <p>Eye signals met: {assessment.eyeSatisfiedCount}</p>
        <p>Eye ready: {assessment.eyeReady ? 'yes' : 'no'}</p>
        <p>ECG ready: {assessment.ecgReady ? 'yes' : 'no'}</p>
        <p className="font-semibold text-textMain">Trigger ready: {assessment.triggerReady ? 'yes' : 'no'}</p>
      </div>

      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => submitSensorSample(buildMockPayload(taskId))}
          className="flex-1 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-white hover:bg-primaryHover"
        >
          Send trigger sample
        </button>
        <button
          type="button"
          onClick={() => submitSensorSample(clearPayload(taskId))}
          className="rounded-lg border border-borderSoft px-3 py-2 text-xs font-medium text-textBody hover:bg-bgAlt"
        >
          Clear
        </button>
      </div>
    </aside>
  );
};

export default SensorMonitor;

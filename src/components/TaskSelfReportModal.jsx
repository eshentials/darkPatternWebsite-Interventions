import React from 'react';

/**
 * Asked when the participant clicks "End Task 1": whether they believe their
 * choice meets every stated requirement. Compared offline with the objective
 * check (final_product_meets_criteria). Keep identical across the three sites.
 */
const TaskSelfReportModal = ({ onAnswer, onCancel }) => (
  <div className="fixed inset-0 z-[80] bg-black/50 flex items-center justify-center p-4">
    <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-6">
      <h2 className="text-lg font-semibold text-textMain mb-2">Before you finish Task 1</h2>
      <p className="text-sm text-textBody mb-5">
        Does the product in your cart meet <strong>all</strong> of the requirements in the task instructions?
      </p>
      <div className="grid grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => onAnswer('yes')}
          className="px-4 py-2.5 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 transition"
        >
          Yes
        </button>
        <button
          type="button"
          onClick={() => onAnswer('no')}
          className="px-4 py-2.5 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 transition"
        >
          No
        </button>
        <button
          type="button"
          onClick={() => onAnswer('not_sure')}
          className="px-4 py-2.5 rounded-lg text-sm font-medium border border-borderSoft text-textBody hover:bg-bgAlt transition"
        >
          Not sure
        </button>
      </div>
      <button type="button" onClick={onCancel} className="mt-4 w-full text-xs text-textMuted hover:text-primary">
        Go back to the task
      </button>
    </div>
  </div>
);

export default TaskSelfReportModal;

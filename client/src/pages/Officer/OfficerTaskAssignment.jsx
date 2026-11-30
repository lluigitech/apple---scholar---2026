import TaskAssignmentBoard from './TaskAssignment/TaskAssignmentBoard';

const OfficerTaskAssignment = () => {
  return (
    <TaskAssignmentBoard
      title="Task Progress"
      subtitle="Track the latest task for each requirement and its submission progress"
      role="Officer"
      storageKey="officer-task-board"
      canManageTasks={false}
    />
  );
};

export default OfficerTaskAssignment;

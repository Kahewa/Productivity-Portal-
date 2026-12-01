import type { Task } from '../types';

export function toggleTaskCompletion(task: Task): Task {
  return {
    ...task,
    completed: !task.completed,
    completedAt: task.completed ? null : new Date().toISOString()
  };
}

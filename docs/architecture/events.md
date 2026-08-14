# Events

Every transition publishes a `task_events` row and a local EventEmitter channel. The API exposes authenticated SSE at `/api/v1/events/tasks/:id`.

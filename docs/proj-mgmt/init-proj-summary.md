# Scope

Task Away is a simple and private family task management application.

## Intended Audience

The intended end users are family members with parent and child accounts.

## Development Model

Free open-source software

## Deployment Model

Install image from GitHub (https://github.com/brandalorian-dev/task-away) using Docker compose to self-host database and web browser front end application. Also access the application using mobile app (Android/iPhone).

# Planned Features

Below are the initial planned features for Task Away (additional features probable in the future):

- Multi-user with concurrent access to view and/or edit.
- Tasks consist of fields for name, description, status, due date, assigner, assignee, created date/time, last modified date/time, closed date/time, and comments (at a minimum).
- Tasks can be grouped by user-defined groups.
- User accounts consist of parent (admin) and child accounts.
- Child accounts cannot delete tasks or modify name, description, or due date fields for their tasks.
- Assignees can request modification of tasks to be approved by the assigner.
- Notifications to remind users of impending due dates or updates (if selected).
- GUI design should be simple to use and hide most details unless selected to view.

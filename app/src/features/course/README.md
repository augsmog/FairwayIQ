# Course Feature

Course selection, download, and offline storage management.

## Overview

Lets the player find courses by proximity or search, download course
data packages for offline use, and manage local storage of those packages.
Course data includes hole layouts, green shapes, hazard polygons, and
elevation profiles.

## Public API

| Export                | Description                                  |
| --------------------- | -------------------------------------------- |
| `Course`              | Core course type                             |
| `HoleLayout`          | Per-hole geometry and metadata               |
| `searchCourses`       | Search courses by name or location           |
| `getNearbyCourses`    | Return courses near a GPS coordinate         |
| `downloadCourse`      | Download a course package for offline use     |
| `getCachedCourse`     | Retrieve a locally-stored course             |
| `deleteCachedCourse`  | Remove a course package from local storage   |

## Dependencies

- `shared/db` — SQLite persistence for cached course data
- `shared/types` — common geometry and coordinate types

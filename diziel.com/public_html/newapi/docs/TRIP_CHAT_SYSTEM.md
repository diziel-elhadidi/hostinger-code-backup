# Trip Chat System - Complete Documentation

**Date:** 2026-01-05  
**Version:** 1.0  
**Status:** Complete Implementation

---

## Table of Contents

1. [Introduction](#introduction)
2. [Overview](#overview)
3. [System Architecture](#system-architecture)
4. [Chat Cycle](#chat-cycle)
5. [API Endpoints](#api-endpoints)
6. [Authorization & Access Control](#authorization--access-control)
7. [Message Flow](#message-flow)
8. [Database Schema](#database-schema)
9. [Events & Broadcasting](#events--broadcasting)
10. [File Attachments](#file-attachments)
11. [Example Flows](#example-flows)
12. [Error Handling](#error-handling)

---

## Introduction

### Purpose

This document provides a comprehensive guide to the Trip Chat System in the Jeeteak backend. The chat system enables real-time communication between trip owners (users) and accepted drivers during a trip's lifecycle, similar to inDriver's chat functionality.

### Key Features

- ✅ Real-time messaging between trip owner and accepted driver
- ✅ Message read/unread status tracking
- ✅ File attachment support (images, PDFs, documents)
- ✅ Paginated message history
- ✅ Unread message count
- ✅ Event-driven architecture for real-time updates
- ✅ Secure access control (only trip participants can access)

---

## Overview

### How It Works

The Trip Chat System is tightly integrated with the trip lifecycle:

1. **Chat Availability**: Chat becomes available once a trip is **accepted** (driver offer accepted)
2. **Participants**: Only the trip owner (user) and accepted driver can send/receive messages
3. **Message Persistence**: All messages are stored in the database
4. **Read Status**: Messages can be marked as read by the recipient
5. **Real-time Updates**: Events are dispatched for real-time notifications

### Similar to inDriver

Like inDriver, the chat is:
- **Trip-specific**: Each trip has its own chat room
- **Private**: Only trip participants can access messages
- **Contextual**: Messages are linked to a specific trip
- **Real-time**: Events enable real-time message delivery

---

## System Architecture

### Components

```
┌─────────────────────────────────────────────────────────┐
│                    Trip Chat System                      │
├─────────────────────────────────────────────────────────┤
│                                                          │
│  ┌──────────────┐    ┌──────────────┐    ┌──────────┐ │
│  │   Model      │    │  Controller  │    │  Event   │ │
│  │ TripMessage  │◄───┤ MessageCtrl  │───►│MessageSent│ │
│  └──────────────┘    └──────────────┘    └──────────┘ │
│         ▲                    │                          │
│         │                    │                          │
│  ┌──────────────┐    ┌──────────────┐                  │
│  │   Resource   │    │ Form Request │                  │
│  │MessageResource│   │StoreMessage  │                  │
│  └──────────────┘    └──────────────┘                  │
│                                                          │
└─────────────────────────────────────────────────────────┘
         │
         ▼
┌─────────────────────────────────────────────────────────┐
│                  Database (trip_messages)                │
└─────────────────────────────────────────────────────────┘
```

### Relationships

```
Trip (1) ──────── (Many) TripMessage
User (1) ──────── (Many) TripMessage (as sender)
```

---

## Chat Cycle

### Lifecycle Stages

```mermaid
stateDiagram-v2
    [*] --> TripCreated: User creates trip
    TripCreated --> TripAccepted: User accepts driver offer
    TripAccepted --> ChatActive: Chat becomes available
    ChatActive --> MessageSent: User/Driver sends message
    MessageSent --> MessageReceived: Recipient receives message
    MessageReceived --> MessageRead: Recipient marks as read
    MessageRead --> ChatActive: Continue chatting
    ChatActive --> TripCompleted: Trip completed
    TripCompleted --> ChatArchived: Chat archived (read-only)
    ChatArchived --> [*]
```

### When Chat Becomes Available

| Trip Status | Chat Available? | Who Can Chat? |
|------------|----------------|---------------|
| **Pending** | ❌ No | - |
| **Accepted** | ✅ Yes | Trip owner + Accepted driver |
| **Started** | ✅ Yes | Trip owner + Accepted driver |
| **Completed** | ✅ Yes (read-only) | Trip owner + Accepted driver |
| **Cancelled** | ✅ Yes (read-only) | Trip owner + Accepted driver |

**Note**: Chat is available once a trip is accepted. Even after completion or cancellation, participants can view chat history.

---

## API Endpoints

### Base URL

All endpoints are prefixed with: `/api/v1/trips/{trip}/messages`

### Authentication

All endpoints require authentication via session cookie.

### 1. Get Messages

**Endpoint**: `GET /api/v1/trips/{trip}/messages`

**Description**: Retrieve paginated list of messages for a trip.

**Authorization**: 
- Trip owner (user)
- Accepted driver
- SuperAdmin

**Query Parameters**:
- `page` (integer, optional): Page number (default: 1)
- `per_page` (integer, optional): Messages per page (default: 50, max: 100)

**Response** (200 OK):
```json
{
  "success": true,
  "message": "Messages retrieved successfully",
  "data": {
    "data": [
      {
        "id": 1,
        "trip_id": 5,
        "message": "Hello, when will you arrive?",
        "attachment_url": null,
        "attachment_type": null,
        "is_read": true,
        "read_at": "2026-01-05T10:30:00Z",
        "sender": {
          "id": 2,
          "name": "Ahmed Ali",
          "email": "ahmed@example.com",
          ...
        },
        "created_at": "2026-01-05T10:25:00Z",
        "updated_at": "2026-01-05T10:25:00Z"
      }
    ],
    "current_page": 1,
    "per_page": 50,
    "total": 15,
    "last_page": 1,
    ...
  }
}
```

### 2. Send Message

**Endpoint**: `POST /api/v1/trips/{trip}/messages`

**Description**: Send a new message in trip chat.

**Authorization**: 
- Trip owner (user)
- Accepted driver
- SuperAdmin

**Request Body** (multipart/form-data):
```
message: string (required, max: 5000 characters)
attachment: file (optional, max: 10MB)
  - Supported types: jpg, jpeg, png, gif, pdf, doc, docx
```

**Response** (201 Created):
```json
{
  "success": true,
  "message": "Message sent successfully",
  "data": {
    "id": 2,
    "trip_id": 5,
    "message": "I'll be there in 10 minutes",
    "attachment_url": "trips/messages/5/uuid.jpg",
    "attachment_type": "image",
    "is_read": false,
    "read_at": null,
    "sender": {
      "id": 3,
      "name": "Mohammed Driver",
      ...
    },
    "created_at": "2026-01-05T10:35:00Z",
    "updated_at": "2026-01-05T10:35:00Z"
  }
}
```

**Events Dispatched**:
- `MessageSent` - Dispatched when message is created

### 3. Mark Messages as Read

**Endpoint**: `POST /api/v1/trips/{trip}/messages/mark-read`

**Description**: Mark all unread messages as read (excluding sender's own messages).

**Authorization**: 
- Trip owner (user)
- Accepted driver
- SuperAdmin

**Response** (200 OK):
```json
{
  "success": true,
  "message": "Messages marked as read successfully",
  "data": {
    "marked_count": 5
  }
}
```

### 4. Get Unread Count

**Endpoint**: `GET /api/v1/trips/{trip}/messages/unread-count`

**Description**: Get count of unread messages (excluding sender's own messages).

**Authorization**: 
- Trip owner (user)
- Accepted driver
- SuperAdmin

**Response** (200 OK):
```json
{
  "success": true,
  "message": "Unread count retrieved successfully",
  "data": {
    "unread_count": 3
  }
}
```

---

## Authorization & Access Control

### Access Rules

| User Role | Can View Messages? | Can Send Messages? | Notes |
|-----------|-------------------|-------------------|-------|
| **Trip Owner** | ✅ Yes | ✅ Yes | User who created the trip |
| **Accepted Driver** | ✅ Yes | ✅ Yes | Driver whose offer was accepted |
| **SuperAdmin** | ✅ Yes | ✅ Yes | Can access all trips |
| **Other Users** | ❌ No | ❌ No | No access |
| **Other Drivers** | ❌ No | ❌ No | No access |

### Implementation

Access control is enforced in:
1. **Form Request** (`StoreMessageRequest::authorize()`)
2. **Controller Methods** (`MessageController::canAccessTrip()`)

---

## Message Flow

### Complete Flow Diagram

```mermaid
sequenceDiagram
    participant User
    participant Driver
    participant API
    participant DB
    participant Event

    Note over User,Driver: Trip is accepted (chat available)

    User->>API: POST /trips/{trip}/messages
    API->>API: Validate (StoreMessageRequest)
    API->>API: Check authorization
    API->>DB: Create TripMessage
    DB-->>API: Message created
    API->>Event: Dispatch MessageSent
    API-->>User: 201 Created + Message

    Event->>Driver: Broadcast notification (optional)

    Driver->>API: GET /trips/{trip}/messages
    API->>API: Check authorization
    API->>DB: Fetch messages
    DB-->>API: Messages list
    API-->>Driver: 200 OK + Messages

    Driver->>API: POST /trips/{trip}/messages/mark-read
    API->>DB: Update messages (is_read = true)
    DB-->>API: Updated count
    API-->>Driver: 200 OK + marked_count
```

### Message Sending Flow

1. **User/Driver** sends message via POST endpoint
2. **API** validates request (StoreMessageRequest)
3. **API** checks authorization (can user send messages for this trip?)
4. **API** stores file attachment if present
5. **API** creates TripMessage record
6. **API** dispatches MessageSent event
7. **API** returns created message (201 Created)

### Message Reading Flow

1. **User/Driver** requests messages via GET endpoint
2. **API** checks authorization
3. **API** fetches paginated messages (oldest first)
4. **API** returns messages with sender information
5. **Recipient** can mark messages as read via POST endpoint

---

## Database Schema

### Table: `trip_messages`

| Column | Type | Description |
|--------|------|-------------|
| `id` | bigint | Primary key |
| `trip_id` | bigint | Foreign key to trips table |
| `sender_id` | bigint | Foreign key to users table (message sender) |
| `message` | text | Message content (max 5000 chars) |
| `attachment_url` | string (nullable) | Path to attached file |
| `attachment_type` | string (nullable) | Type: image, pdf, document, file |
| `is_read` | boolean | Read status (default: false) |
| `read_at` | timestamp (nullable) | When message was read |
| `created_at` | timestamp | Message creation time |
| `updated_at` | timestamp | Last update time |

### Indexes

- `trip_id, created_at` - For fetching messages ordered by time
- `trip_id, sender_id` - For filtering by sender
- `sender_id, created_at` - For user's message history

### Relationships

```php
TripMessage belongsTo Trip
TripMessage belongsTo User (as sender)
Trip hasMany TripMessage
User hasMany TripMessage (as sender)
```

---

## Events & Broadcasting

### MessageSent Event

**Event Class**: `App\Events\Trip\MessageSent`

**Dispatched When**: A new message is created

**Event Properties**:
- `$message` (TripMessage) - The created message
- `$trip` (Trip) - The trip this message belongs to
- `$sender` (User) - The user who sent the message

**Usage**: 
- Can be used for real-time notifications
- Can be used for push notifications (FCM)
- Can be used for WebSocket broadcasting

**Example Listener** (optional):
```php
class SendMessageNotification
{
    public function handle(MessageSent $event)
    {
        // Send push notification to recipient
        // Or broadcast via WebSocket
    }
}
```

---

## File Attachments

### Supported File Types

| Type | Extensions | MIME Types | Max Size |
|------|-----------|------------|----------|
| **Images** | jpg, jpeg, png, gif | image/jpeg, image/png, image/gif, image/webp | 10MB |
| **PDF** | pdf | application/pdf | 10MB |
| **Documents** | doc, docx | application/msword, application/vnd.openxmlformats... | 10MB |

### Storage

- **Disk**: `public`
- **Path**: `trips/messages/{trip_id}/{uuid}.{extension}`
- **URL**: Files are accessible via public storage URL

### Attachment Type Detection

The system automatically detects attachment type based on MIME type:
- Images → `attachment_type = "image"`
- PDF → `attachment_type = "pdf"`
- Documents → `attachment_type = "document"`
- Other → `attachment_type = "file"`

---

## Example Flows

### Flow 1: User Sends Message, Driver Replies

1. **Trip Status**: Accepted
2. **User** sends: "Hello, I'm ready to be picked up"
   ```
   POST /api/v1/trips/5/messages
   { "message": "Hello, I'm ready to be picked up" }
   ```
3. **Driver** receives notification (via event)
4. **Driver** fetches messages:
   ```
   GET /api/v1/trips/5/messages
   ```
5. **Driver** replies: "I'll be there in 5 minutes"
   ```
   POST /api/v1/trips/5/messages
   { "message": "I'll be there in 5 minutes" }
   ```
6. **User** marks messages as read:
   ```
   POST /api/v1/trips/5/messages/mark-read
   ```

### Flow 2: Driver Sends Location Image

1. **Driver** sends message with image:
   ```
   POST /api/v1/trips/5/messages
   Content-Type: multipart/form-data
   
   message: "Here's my current location"
   attachment: [image file]
   ```
2. **System** stores image at: `trips/messages/5/{uuid}.jpg`
3. **System** creates message with `attachment_url` and `attachment_type = "image"`
4. **User** receives message with image URL

### Flow 3: Check Unread Count

1. **User** checks unread messages:
   ```
   GET /api/v1/trips/5/messages/unread-count
   ```
2. **Response**: `{ "unread_count": 3 }`
3. **User** fetches messages and marks as read:
   ```
   GET /api/v1/trips/5/messages
   POST /api/v1/trips/5/messages/mark-read
   ```

---

## Error Handling

### Common Error Responses

| Status Code | Error | Description |
|------------|-------|-------------|
| **401** | Unauthenticated | User not logged in |
| **403** | Forbidden | User not authorized to access this trip's messages |
| **404** | Not Found | Trip not found |
| **422** | Validation Error | Invalid request data (message too long, invalid file type, etc.) |

### Error Response Format

```json
{
  "success": false,
  "message": "Error message here",
  "errors": {
    "message": ["The message field is required."],
    "attachment": ["The attachment must be a file of type: jpg, jpeg, png, gif, pdf, doc, docx."]
  }
}
```

---

## Summary

### Key Points

✅ **Trip-Specific Chat**: Each trip has its own chat room  
✅ **Secure Access**: Only trip participants can access messages  
✅ **File Support**: Images, PDFs, and documents can be attached  
✅ **Read Status**: Messages can be marked as read  
✅ **Pagination**: Messages are paginated for performance  
✅ **Events**: MessageSent event enables real-time updates  
✅ **Unread Count**: API endpoint to check unread message count  

### API Endpoints Summary

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/v1/trips/{trip}/messages` | Get messages (paginated) |
| `POST` | `/api/v1/trips/{trip}/messages` | Send message |
| `POST` | `/api/v1/trips/{trip}/messages/mark-read` | Mark messages as read |
| `GET` | `/api/v1/trips/{trip}/messages/unread-count` | Get unread count |

---

**Status: COMPLETE ✅**

The Trip Chat System is fully implemented and ready for production use.




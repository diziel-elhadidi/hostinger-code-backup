# Jeeteak Backend API - Flutter Integration Guide

**Version:** 1.0  
**Last Updated:** 2025-12-06  
**Base URL:** `https://api.jeeteak.com/api/v1`  
**Swagger Documentation:** `https://api.jeeteak.com/api/documentation`

---

## Table of Contents

- [Overview](#overview)
- [Complete Application Lifecycles](#complete-application-lifecycles)
  - [User App - Full Journey](#user-app---full-journey)
  - [Driver App - Full Journey](#driver-app---full-journey)
  - [Super Admin - Full Journey](#super-admin---full-journey)
- [Authentication](#authentication)
- [User App - Trip Lifecycle](#user-app---trip-lifecycle)
- [Driver App - Trip Lifecycle](#driver-app---trip-lifecycle)
- [Super Admin Web - Management](#super-admin-web---management)
- [API Reference](#api-reference)
- [Error Handling](#error-handling)
- [Best Practices](#best-practices)

---

## Complete Application Lifecycles

### User App - Full Journey

Complete flow from first app open to logout, covering all scenarios.

```mermaid
flowchart TD
    Start([Open App]) --> CheckAuth{Already<br/>Logged In?}
    CheckAuth -->|Yes| UserHome[User Home]
    CheckAuth -->|No| Welcome[Welcome Screen]
    
    Welcome --> ChooseAuth{New User?}
    ChooseAuth -->|Yes| Signup[Sign Up]
    ChooseAuth -->|No| Login[Login]
    
    Signup --> FillInfo[Fill Name, Email,<br/>Password, Phone]
    FillInfo --> SubmitReg[POST /register]
    SubmitReg --> RegSuccess{Success?}
    RegSuccess -->|No, Validation Error| FillInfo
    RegSuccess -->|No, Email Exists| Login
    RegSuccess -->|Yes| AutoLogin[Auto Login]
    AutoLogin --> UserHome
    
    Login --> EnterCreds[Enter Email<br/>& Password]
    EnterCreds --> SubmitLogin[POST /login]
    SubmitLogin --> LoginSuccess{Success?}
    LoginSuccess -->|No, Invalid Creds| EnterCreds
    LoginSuccess -->|Yes| CheckDriver{Is Driver<br/>Account?}
    CheckDriver -->|Yes| ErrorDriver[Error: Use Driver App]
    CheckDriver -->|No| UserHome
    
    UserHome --> Actions{User Action}
    
    Actions -->|View Profile| Profile[GET /user]
    Profile --> UpdateProfile{Update?}
    UpdateProfile -->|Yes| EditProfile[PUT /users/:id]
    EditProfile --> Profile
    UpdateProfile -->|No| Actions
    
    Actions -->|Create Trip| TripForm[Trip Creation<br/>Form]
    TripForm --> EnterDest[Enter Pickup &<br/>Destination]
    EnterDest --> SelectVehicle[Select Vehicle<br/>Type]
    SelectVehicle --> SetPrice[Set Base Price]
    SetPrice --> ScheduleTime[Schedule Time]
    ScheduleTime --> AddNotes[Add Description<br/>& Notes]
    AddNotes --> SubmitTrip[POST /trips]
    SubmitTrip --> TripCreated{Success?}
    TripCreated -->|No| TripForm
    TripCreated -->|Yes| PendingTrip[Trip Status:<br/>Pending]
    
    PendingTrip --> WaitOffers{Wait for<br/>Offers}
    WaitOffers -->|Edit Trip| UpdateTrip[PUT /trips/:id]
    UpdateTrip --> PendingTrip
    WaitOffers -->|Delete Trip| DeleteTrip[DELETE /trips/:id]
    DeleteTrip --> Actions
    WaitOffers -->|Poll Updates| CheckOffers[GET /trips/:id/offers]
    CheckOffers --> HasOffers{Has<br/>Offers?}
    HasOffers -->|No| WaitOffers
    HasOffers -->|Yes| ViewOffers[View All<br/>Offers]
    
    ViewOffers --> CompareOffers[Compare Prices,<br/>Ratings, Reviews]
    CompareOffers --> SelectOffer{Choose<br/>Offer?}
    SelectOffer -->|Not Yet| WaitOffers
    SelectOffer -->|Yes| AcceptOffer[POST /trips/:id/<br/>accept-offer]
    AcceptOffer --> TripAccepted[Trip Status:<br/>Accepted]
    
    TripAccepted --> WaitStart{Wait for<br/>Trip Start}
    WaitStart -->|Cancel| CancelAccepted[POST /trips/:id/<br/>cancel]
    CancelAccepted --> Actions
    WaitStart -->|Driver Contacts| Coordinate[Coordinate via<br/>Phone/Chat]
    WaitStart -->|Ready to Start| StartTrip[POST /trips/:id/<br/>start]
    StartTrip --> TripStarted[Trip Status:<br/>Started]
    
    TripStarted --> InProgress{During<br/>Trip}
    InProgress -->|Track Location| TrackDriver[Real-time<br/>Updates]
    TrackDriver --> InProgress
    InProgress -->|Cancel| CancelStarted[POST /trips/:id/<br/>cancel]
    CancelStarted --> Actions
    InProgress -->|Arrived| WaitComplete[Wait Driver<br/>Complete]
    
    WaitComplete --> DriverComplete[Driver Marks<br/>Complete]
    DriverComplete --> TripCompleted[Trip Status:<br/>Completed]
    TripCompleted --> RateTrip[Rate Driver &<br/>Leave Review]
    RateTrip --> ViewHistory[View Trip<br/>History]
    ViewHistory --> Actions
    
    Actions -->|View My Trips| ListTrips[GET /trips]
    ListTrips --> TripList[Show All Trips]
    TripList --> FilterTrips{Filter}
    FilterTrips -->|Pending| ShowPending[Show Pending]
    FilterTrips -->|Completed| ShowCompleted[Show Completed]
    FilterTrips -->|Cancelled| ShowCancelled[Show Cancelled]
    ShowPending --> Actions
    ShowCompleted --> Actions
    ShowCancelled --> Actions
    
    Actions -->|Logout| Logout[POST /logout]
    Logout --> ClearSession[Clear Session<br/>& Cookies]
    ClearSession --> Welcome
    
    Profile --> Logout
    ErrorDriver --> Logout
```

#### User App Scenarios

**Scenario 1: First-Time User - Successful Trip**
1. Open app → See welcome screen
2. Tap "Sign Up" → Fill form (name, email, password, phone)
3. POST `/register` → Success (auto-login)
4. Navigate to home → Tap "Request Trip"
5. Enter pickup & destination → Select "Sedan"
6. Set base price $25 → Schedule for tomorrow 10 AM
7. Add notes → POST `/trips` → Trip created (ID: 1)
8. Wait for offers → Poll GET `/trips/1/offers` every 5s
9. See 3 offers → Compare prices ($30, $28, $32)
10. Select $28 offer → POST `/trips/1/accept-offer`
11. Trip accepted → Wait for tomorrow
12. Next day: Driver arrives → POST `/trips/1/start`
13. Trip in progress → Track location
14. Arrive destination → Driver marks complete
15. Rate driver 5 stars → View trip history
16. Logout → POST `/logout`

**Scenario 2: Returning User - Cancel Trip**
1. Open app → Already logged in
2. Home screen → Tap "Request Trip"
3. Create trip → POST `/trips` (ID: 5)
4. See 2 offers → Plans change
5. Cancel trip → POST `/trips/5/cancel` with reason
6. Trip cancelled → Back to home
7. View trip history → See cancelled trip

**Scenario 3: User Accidentally Uses Driver Email**
1. Try to login with driver account email
2. POST `/login` → Success but role check fails
3. Show error: "This is a driver account. Please use the Driver App"
4. Redirect to login screen

**Scenario 4: Trip Update Before Offers**
1. Create trip for 2 PM
2. Realize time should be 3 PM
3. PUT `/trips/:id` with updated `scheduled_at`
4. Trip updated → Continue waiting for offers

**Scenario 5: Multiple Active Trips**
1. User has 2 pending trips
2. GET `/trips` → Shows both trips
3. Filter by status → View separately
4. Each trip can have different offers

---

### Driver App - Full Journey

Complete flow from registration to completing trips.

```mermaid
flowchart TD
    Start([Open App]) --> CheckAuth{Already<br/>Logged In?}
    CheckAuth -->|Yes| CheckDriver{Is<br/>Driver?}
    CheckAuth -->|No| Welcome[Welcome Screen]
    
    Welcome --> HasAccount{Has<br/>Account?}
    HasAccount -->|No| UserSignup[Sign Up as<br/>Regular User]
    HasAccount -->|Yes| Login[Login]
    
    UserSignup --> FillUserInfo[Fill Basic Info]
    FillUserInfo --> POST_Register[POST /register]
    POST_Register --> UserCreated[User Account<br/>Created]
    UserCreated --> Login
    
    Login --> EnterCreds[Enter Email<br/>& Password]
    EnterCreds --> POST_Login[POST /login]
    POST_Login --> LoginSuccess{Success?}
    LoginSuccess -->|No| EnterCreds
    LoginSuccess -->|Yes| CheckDriver
    
    CheckDriver -->|No, Regular User| DriverReg[Register as<br/>Driver]
    CheckDriver -->|Yes, Pending| CheckStatus{Driver<br/>Status?}
    CheckDriver -->|Yes, Active| DriverHome[Driver Home]
    
    DriverReg --> FillDriverInfo[Fill License No,<br/>Expiry, Bio]
    FillDriverInfo --> POST_DriverReg[POST /drivers/<br/>register]
    POST_DriverReg --> DriverPending[Status: Pending]
    
    DriverPending --> UploadDocs[Upload<br/>Documents]
    UploadDocs --> ChooseDocType{Document<br/>Type}
    ChooseDocType -->|License| UploadLicense[POST /drivers/:id/<br/>documents]
    ChooseDocType -->|ID Card| UploadID[POST /drivers/:id/<br/>documents]
    ChooseDocType -->|Vehicle Reg| UploadVehicleReg[POST /drivers/:id/<br/>documents]
    UploadLicense --> MoreDocs{More<br/>Docs?}
    UploadID --> MoreDocs
    UploadVehicleReg --> MoreDocs
    MoreDocs -->|Yes| ChooseDocType
    MoreDocs -->|No| WaitVerify[Wait Admin<br/>Verification]
    
    WaitVerify --> PollStatus[Poll GET<br/>/drivers/:id]
    PollStatus --> CheckVerified{Verified?}
    CheckVerified -->|No, Rejected| ErrorRejected[Registration<br/>Rejected]
    CheckVerified -->|No, Still Pending| WaitVerify
    CheckVerified -->|Yes| DriverVerified[Driver Verified!]
    
    DriverVerified --> AddVehicle[Add Vehicle]
    AddVehicle --> FillVehicle[Fill Type, Make,<br/>Model, Year, etc]
    FillVehicle --> POST_Vehicle[POST /vehicles]
    POST_Vehicle --> VehicleAdded[Vehicle Added<br/>Unverified]
    VehicleAdded --> WaitVehicleVerify[Wait Admin<br/>Vehicle Verify]
    WaitVehicleVerify --> VehicleVerified[Vehicle Verified]
    VehicleVerified --> DriverHome
    
    CheckStatus -->|Pending| DriverPending
    CheckStatus -->|Active| DriverHome
    CheckStatus -->|Suspended| ErrorSuspend[Account<br/>Suspended]
    
    DriverHome --> DriverActions{Driver<br/>Action}
    
    DriverActions -->|Browse Trips| BrowseTrips[GET /trips]
    BrowseTrips --> ViewAvailable[View Pending<br/>Trips]
    ViewAvailable --> SelectTrip{Choose<br/>Trip?}
    SelectTrip -->|No| DriverActions
    SelectTrip -->|Yes| ViewTripDetail[GET /trips/:id]
    
    ViewTripDetail --> CheckDistance[Check Distance,<br/>Time, Base Price]
    CheckDistance --> DecideOffer{Make<br/>Offer?}
    DecideOffer -->|No| BrowseTrips
    DecideOffer -->|Yes| FillOffer[Enter Price &<br/>Notes]
    FillOffer --> SelectVehicle[Select Vehicle<br/>to Use]
    SelectVehicle --> POST_Offer[POST /trips/:id/<br/>offers]
    POST_Offer --> OfferCreated{Success?}
    OfferCreated -->|No, Already Have Offer| UpdateExisting[PUT /trips/:id/<br/>offers/:offerId]
    OfferCreated -->|Yes| OfferPending[Offer Status:<br/>Pending]
    UpdateExisting --> OfferPending
    
    OfferPending --> WaitAccept{Wait User<br/>Decision}
    WaitAccept -->|Change Mind| WithdrawOffer[POST /trips/:id/<br/>offers/:id/withdraw]
    WithdrawOffer --> BrowseTrips
    WaitAccept -->|Update Offer| UpdatePrice[PUT /trips/:id/<br/>offers/:id]
    UpdatePrice --> OfferPending
    WaitAccept -->|User Accepts| OfferAccepted[Offer Accepted!]
    WaitAccept -->|User Rejects| OfferRejected[Offer Rejected]
    WaitAccept -->|Offer Expires| OfferExpired[Offer Auto-<br/>Withdrawn]
    
    OfferRejected --> BrowseTrips
    OfferExpired --> BrowseTrips
    
    OfferAccepted --> PrepareTrip[Prepare for<br/>Trip]
    PrepareTrip --> ContactUser[Contact User<br/>via Phone]
    ContactUser --> OnWayPickup[Drive to Pickup<br/>Location]
    OnWayPickup --> ArrivedPickup[Arrived at<br/>Pickup]
    ArrivedPickup --> UserReady{User<br/>Ready?}
    UserReady -->|No| WaitUser[Wait]
    WaitUser --> UserReady
    UserReady -->|Yes| StartTrip[POST /trips/:id/<br/>start]
    StartTrip --> TripStarted[Trip Status:<br/>Started]
    
    TripStarted --> DriveDestination[Drive to<br/>Destination]
    DriveDestination --> UpdateLocation[Send Location<br/>Updates]
    UpdateLocation --> NearDestination{Near<br/>Destination?}
    NearDestination -->|No| DriveDestination
    NearDestination -->|Yes| ArrivedDest[Arrived at<br/>Destination]
    
    ArrivedDest --> DropOffUser[Drop Off User]
    DropOffUser --> CompleteTrip[POST /trips/:id/<br/>complete]
    CompleteTrip --> TripCompleted[Trip Completed]
    TripCompleted --> GetPayment[Receive Payment]
    GetPayment --> ViewEarnings[View Earnings]
    ViewEarnings --> DriverActions
    
    DriverActions -->|View My Offers| MyOffers[GET /trips/:id/<br/>offers]
    MyOffers --> ShowOffers[Show Pending,<br/>Accepted, Rejected]
    ShowOffers --> DriverActions
    
    DriverActions -->|View Active Trips| ActiveTrips[GET /trips<br/>Filter: Accepted/<br/>Started]
    ActiveTrips --> ShowActive[Show Active<br/>Trips]
    ShowActive --> DriverActions
    
    DriverActions -->|Manage Vehicles| VehicleList[GET /drivers/:id/<br/>vehicles]
    VehicleList --> VehicleOps{Operation}
    VehicleOps -->|Add New| AddVehicle
    VehicleOps -->|Update| UpdateVehicle[PUT /vehicles/:id]
    VehicleOps -->|Set Primary| SetPrimary[POST /vehicles/:id/<br/>set-primary]
    UpdateVehicle --> DriverActions
    SetPrimary --> DriverActions
    
    DriverActions -->|Profile| ViewProfile[GET /drivers/:id]
    ViewProfile --> ShowStats[Show Rating,<br/>Total Trips,<br/>Earnings]
    ShowStats --> DriverActions
    
    DriverActions -->|Logout| Logout[POST /logout]
    Logout --> ClearSession[Clear Session]
    ClearSession --> Welcome
    
    ErrorSuspend --> ContactSupport[Contact Support]
    ErrorRejected --> ReApply[Fix Issues &<br/>Re-apply]
```

#### Driver App Scenarios

**Scenario 1: New Driver - Complete Registration**
1. Download app → Signup as regular user
2. POST `/register` → User account created
3. Login → See "Register as Driver" prompt
4. Fill license number, expiry date, bio
5. POST `/drivers/register` → Driver pending
6. Upload license photo → POST `/drivers/:id/documents`
7. Upload ID card → POST `/drivers/:id/documents`
8. Upload vehicle registration → POST `/drivers/:id/documents`
9. Wait for admin verification (status: pending)
10. Admin approves → Poll GET `/drivers/:id` shows verified
11. Add vehicle → POST `/vehicles`
12. Wait vehicle verification
13. Vehicle approved → Ready to accept trips
14. Browse trips → GET `/trips`

**Scenario 2: Experienced Driver - Make Offer**
1. Login → Already verified driver
2. Browse trips → See 5 pending trips
3. Select trip ID 10 → GET `/trips/10`
4. Check route (5 miles) and base price ($25)
5. Decide to offer $28 → POST `/trips/10/offers`
6. Offer created → Wait for user decision
7. User accepts → Receive notification
8. Contact user → Coordinate pickup
9. Drive to pickup → POST `/trips/10/start`
10. Complete trip → POST `/trips/10/complete`
11. View earnings for the day

**Scenario 3: Driver Updates Offer**
1. Made offer of $35 for trip
2. Realize price too high → Competitors at $30
3. PUT `/trips/:id/offers/:offerId` with new price $31
4. Offer updated → User sees updated price

**Scenario 4: Driver Withdraws Offer**
1. Made 3 offers on different trips
2. One offer accepted → Cancel other 2 offers
3. POST `/trips/:id/offers/:id/withdraw` for each
4. Offers withdrawn → Focus on accepted trip

**Scenario 5: Offer Auto-Expires**
1. Driver makes offer with 30 min expiration
2. User doesn't respond within 30 minutes
3. System auto-withdraws offer (cron job)
4. Driver sees offer status: withdrawn
5. Can make new offer if trip still pending

**Scenario 6: Account Suspended**
1. Login → Driver account suspended
2. Show error message
3. Provide support contact info
4. Cannot access driver features

**Scenario 7: Multiple Vehicles**
1. Driver has 2 vehicles (Sedan + SUV)
2. View vehicle list → GET `/drivers/:id/vehicles`
3. See trip requiring SUV → Select SUV for offer
4. Create offer using SUV → POST `/trips/:id/offers`
5. Later: Set Sedan as primary → POST `/vehicles/:id/set-primary`

---

### Super Admin - Full Journey

Complete admin workflow for platform management.

```mermaid
flowchart TD
    Start([Open Admin<br/>Panel]) --> CheckAuth{Is Admin<br/>Logged In?}
    CheckAuth -->|Yes| Dashboard[Admin<br/>Dashboard]
    CheckAuth -->|No| AdminLogin[Admin Login]
    
    AdminLogin --> EnterAdmin[Enter Admin<br/>Credentials]
    EnterAdmin --> POST_Login[POST /login]
    POST_Login --> Verify{Is Super<br/>Admin?}
    Verify -->|No| Error[Access Denied]
    Verify -->|Yes| Dashboard
    
    Dashboard --> ViewStats[View Platform<br/>Statistics]
    ViewStats --> ShowMetrics[Total Users,<br/>Drivers, Trips,<br/>Revenue]
    ShowMetrics --> AdminActions{Admin<br/>Action}
    
    AdminActions -->|Manage Users| UserMgmt[User<br/>Management]
    UserMgmt --> UserList[GET /users]
    UserList --> ShowUsers[Display All<br/>Users]
    ShowUsers --> UserOps{User<br/>Operation}
    
    UserOps -->|View Details| ViewUser[GET /users/:id]
    ViewUser --> UserDetails[Show Profile,<br/>Trips, Activity]
    UserDetails --> UserOps
    
    UserOps -->|Create New| CreateUser[POST /users]
    CreateUser --> FillUserForm[Fill Name, Email,<br/>Password, Roles]
    FillUserForm --> UserCreated[User Created]
    UserCreated --> UserList
    
    UserOps -->|Edit User| EditUser[PUT /users/:id]
    EditUser --> UpdateInfo[Update Name,<br/>Email, Phone]
    UpdateInfo --> UserSaved[User Updated]
    UserSaved --> UserList
    
    UserOps -->|Manage Roles| EditRoles[PUT /users/:id/<br/>roles]
    EditRoles --> SelectRoles[Select Roles:<br/>user, driver,<br/>super_admin]
    SelectRoles --> RolesSaved[Roles Updated]
    RolesSaved --> UserList
    
    UserOps -->|Delete User| ConfirmDelete{Confirm<br/>Delete?}
    ConfirmDelete -->|No| UserList
    ConfirmDelete -->|Yes| DELETE_User[DELETE /users/:id]
    DELETE_User --> UserDeleted[User Deleted]
    UserDeleted --> UserList
    
    UserOps -->|Back| AdminActions
    
    AdminActions -->|Manage Drivers| DriverMgmt[Driver<br/>Management]
    DriverMgmt --> DriverList[GET /drivers]
    DriverList --> ShowDrivers[Display All<br/>Drivers]
    ShowDrivers --> FilterDrivers{Filter By}
    FilterDrivers -->|All| ShowDrivers
    FilterDrivers -->|Pending| ShowPending[Pending<br/>Verification]
    FilterDrivers -->|Active| ShowActive[Active Drivers]
    FilterDrivers -->|Suspended| ShowSuspended[Suspended<br/>Drivers]
    
    ShowPending --> PendingOps{Operation}
    PendingOps -->|Review| ReviewDriver[GET /drivers/:id]
    ReviewDriver --> CheckDocs[Check Documents,<br/>License, Details]
    CheckDocs --> VerifyDecision{Approve?}
    VerifyDecision -->|No| RejectDriver[Update Status:<br/>Rejected]
    VerifyDecision -->|Yes| VerifyDriver[POST /drivers/:id/<br/>verify]
    VerifyDriver --> DriverVerified[Driver Verified]
    RejectDriver --> DriverList
    DriverVerified --> DriverList
    
    ShowActive --> ActiveOps{Operation}
    ActiveOps -->|View Stats| DriverStats[Show Rating,<br/>Trips, Earnings]
    DriverStats --> ActiveOps
    ActiveOps -->|Suspend| SuspendDriver[Update Status:<br/>Suspended]
    SuspendDriver --> DriverList
    ActiveOps -->|Back| DriverList
    
    ShowSuspended --> ReactivateOps{Operation}
    ReactivateOps -->|Reactivate| ActivateDriver[Update Status:<br/>Active]
    ActivateDriver --> DriverList
    ReactivateOps -->|Back| DriverList
    
    PendingOps -->|Back| DriverList
    ShowActive --> DriverList
    ShowSuspended --> DriverList
    FilterDrivers -->|Back| AdminActions
    
    AdminActions -->|Manage Vehicles| VehicleMgmt[Vehicle<br/>Management]
    VehicleMgmt --> VehicleList[GET /vehicles]
    VehicleList --> ShowVehicles[Display All<br/>Vehicles]
    ShowVehicles --> VehicleOps{Vehicle<br/>Operation}
    
    VehicleOps -->|Verify Vehicle| SelectVehicle[Select Unverified<br/>Vehicle]
    SelectVehicle --> CheckVehicle[Check Make,<br/>Model, Plate,<br/>Documents]
    CheckVehicle --> VerifyVehicle[POST /vehicles/:id/<br/>verify]
    VerifyVehicle --> VehicleVerified[Vehicle Verified]
    VehicleVerified --> VehicleList
    
    VehicleOps -->|Delete| ConfirmVehDelete{Confirm?}
    ConfirmVehDelete -->|Yes| DELETE_Vehicle[DELETE /vehicles/<br/>:id]
    DELETE_Vehicle --> VehicleList
    ConfirmVehDelete -->|No| VehicleList
    
    VehicleOps -->|Back| AdminActions
    
    AdminActions -->|Manage Trips| TripMgmt[Trip<br/>Management]
    TripMgmt --> TripList[GET /trips]
    TripList --> ShowTrips[Display All Trips]
    ShowTrips --> TripFilter{Filter}
    TripFilter -->|Pending| ShowPendingTrips[Pending Trips]
    TripFilter -->|Accepted| ShowAcceptedTrips[Accepted Trips]
    TripFilter -->|Started| ShowStartedTrips[Started Trips]
    TripFilter -->|Completed| ShowCompletedTrips[Completed Trips]
    TripFilter -->|Cancelled| ShowCancelledTrips[Cancelled Trips]
    
    ShowPendingTrips --> TripOps{Operation}
    ShowAcceptedTrips --> TripOps
    ShowStartedTrips --> TripOps
    ShowCompletedTrips --> TripOps
    ShowCancelledTrips --> TripOps
    
    TripOps -->|View Details| ViewTrip[GET /trips/:id]
    ViewTrip --> ShowTripDetails[Show User, Driver,<br/>Offers, Timeline]
    ShowTripDetails --> TripOps
    
    TripOps -->|Cancel Trip| ForceCancel[DELETE /trips/:id]
    ForceCancel --> TripList
    
    TripOps -->|View Offers| TripOffers[GET /trips/:id/<br/>offers]
    TripOffers --> ShowOffers[Display All<br/>Offers]
    ShowOffers --> TripOps
    
    TripOps -->|Back| TripList
    TripFilter -->|Back| AdminActions
    
    AdminActions -->|View Reports| Reports[Analytics &<br/>Reports]
    Reports --> SelectReport{Report<br/>Type}
    SelectReport -->|Revenue| RevenueReport[Total Revenue,<br/>by Period]
    SelectReport -->|User Growth| UserGrowth[New Users,<br/>Active Users]
    SelectReport -->|Trip Stats| TripStats[Total Trips,<br/>Completion Rate]
    SelectReport -->|Driver Perf| DriverPerf[Top Drivers,<br/>Ratings]
    
    RevenueReport --> Reports
    UserGrowth --> Reports
    TripStats --> Reports
    DriverPerf --> Reports
    SelectReport -->|Back| AdminActions
    
    AdminActions -->|System Settings| Settings[System<br/>Configuration]
    Settings --> ConfigOps{Setting}
    ConfigOps -->|Pricing Rules| PricingRules[Set Base Prices]
    ConfigOps -->|Comm Rate| CommRate[Platform<br/>Commission %]
    ConfigOps -->|Vehicle Types| VehicleTypes[Manage Types]
    
    PricingRules --> Settings
    CommRate --> Settings
    VehicleTypes --> Settings
    ConfigOps -->|Back| AdminActions
    
    AdminActions -->|Logout| AdminLogout[POST /logout]
    AdminLogout --> ClearAdminSession[Clear Session]
    ClearAdminSession --> AdminLogin
```

#### Super Admin Scenarios

**Scenario 1: Admin Verifies New Driver**
1. Login to admin panel → See dashboard
2. Navigate to "Drivers" → Filter "Pending"
3. See new driver registration → Click to review
4. GET `/drivers/15` → View driver details
5. Check uploaded documents (license, ID, vehicle reg)
6. Verify license number and expiry date
7. Documents look good → Click "Verify Driver"
8. POST `/drivers/15/verify` → Driver status: active
9. Email sent to driver: "Your account has been verified"

**Scenario 2: Admin Manages Vehicle Verification**
1. Navigate to "Vehicles" tab
2. GET `/vehicles` → Show all vehicles
3. Filter "Unverified" → See 5 pending vehicles
4. Select vehicle → Check make, model, year, plate
5. Verify plate number matches document
6. Click "Verify Vehicle"
7. POST `/vehicles/20/verify` → Vehicle verified
8. Driver can now use vehicle for trips

**Scenario 3: Admin Suspends Problematic Driver**
1. Receive complaint about driver ID 10
2. Navigate to Drivers → Search for driver
3. GET `/drivers/10` → View driver profile
4. Check trip history, ratings, reviews
5. See multiple 1-star ratings and complaints
6. Decide to suspend → PUT `/drivers/10`
7. Set status to "suspended"
8. Driver cannot accept new trips
9. Send notification to driver

**Scenario 4: Admin Creates New User**
1. Navigate to Users → Click "Add User"
2. Fill form: Name, Email, Password
3. Select roles: ["user"]
4. POST `/users` → User created
5. New user receives welcome email
6. Can now login to user app

**Scenario 5: Admin Promotes User to Admin**
1. Select user ID 50 → View profile
2. Click "Edit Roles"
3. PUT `/users/50/roles` with ["super_admin"]
4. User now has admin access
5. User can login to admin panel

**Scenario 6: Admin Force-Cancels Trip**
1. User reports issue with trip
2. Navigate to Trips → Search trip ID 100
3. GET `/trips/100` → View details
4. See trip is stuck in "started" status for 3 hours
5. Decide to force cancel
6. DELETE `/trips/100` → Trip cancelled
7. Refund user, compensate driver

**Scenario 7: Admin Reviews Platform Analytics**
1. Navigate to Reports → Select "Revenue"
2. View total revenue: $50,000 this month
3. View breakdown by day, week, month
4. Switch to "Trip Stats"
5. See 500 completed trips, 95% completion rate
6. Export report as PDF

**Scenario 8: Admin Updates System Settings**
1. Navigate to Settings → "Pricing Rules"
2. Update base price for sedan: $20 → $22
3. Update commission rate: 15% → 18%
4. Save changes → Apply to new trips only

---

## Overview

The Jeeteak platform consists of three main applications:

1. **User App (Flutter)** - Customers request trips
2. **Driver App (Flutter)** - Drivers accept and complete trips
3. **Super Admin Web (Flutter Web)** - Admins manage the entire platform

### Key Features

- **Session-based Authentication** (Laravel Fortify)
- **Bilingual Support** (English & Arabic)
- **Real-time Updates** via events
- **Comprehensive Role-based Access Control**

---

## Authentication

### Session-Based Authentication

All three apps use **session-based authentication** with Laravel Sanctum.

### Common Headers

```dart
Map<String, String> headers = {
  'Accept': 'application/json',
  'Content-Type': 'application/json',
  'Accept-Language': 'en', // or 'ar' for Arabic
  'X-Requested-With': 'XMLHttpRequest',
};
```

### Authentication Flow

```mermaid
sequenceDiagram
    participant App as Flutter App
    participant API as Backend API
    
    App->>API: POST /login (email, password)
    API-->>App: 200 OK + Set-Cookie (session)
    App->>API: GET /user (with session cookie)
    API-->>App: User data
    Note over App: Store session, Navigate to home
```

---

## User App - Trip Lifecycle

### Complete User Journey

```mermaid
stateDiagram-v2
    [*] --> Login: Open App
    Login --> CreateTrip: Authenticated
    CreateTrip --> PendingTrip: Trip Created
    PendingTrip --> ViewOffers: Drivers Make Offers
    ViewOffers --> AcceptOffer: Select Best Offer
    AcceptOffer --> TripAccepted: Offer Accepted
    TripAccepted --> TripStarted: Driver/User Starts
    TripStarted --> TripCompleted: Driver Completes
    TripCompleted --> [*]: Rate Driver
    
    PendingTrip --> CancelTrip: Cancel Before Accept
    TripAccepted --> CancelTrip: Cancel After Accept
    TripStarted --> CancelTrip: Cancel During Trip
    CancelTrip --> [*]
```

### User App APIs

#### 1. Authentication APIs

##### Login
```dart
// POST /login
Future<Map<String, dynamic>> login(String email, String password) async {
  final response = await http.post(
    Uri.parse('$baseUrl/login'),
    headers: headers,
    body: jsonEncode({
      'email': email,
      'password': password,
    }),
  );
  // Store cookies from response headers
  return jsonDecode(response.body);
}
```

**Request:**
```json
{
  "email": "user@example.com",
  "password": "password123"
}
```

**Response:**
```json
{
  "success": true,
  "message": "Login successful",
  "data": {
    "id": 1,
    "name": "John Doe",
    "email": "user@example.com",
    "role": "user"
  }
}
```

##### Register
```dart
// POST /register
Future<Map<String, dynamic>> register({
  required String name,
  required String email,
  required String password,
  required String passwordConfirmation,
  String? phone,
}) async {
  final response = await http.post(
    Uri.parse('$baseUrl/register'),
    headers: headers,
    body: jsonEncode({
      'name': name,
      'email': email,
      'password': password,
      'password_confirmation': passwordConfirmation,
      'phone': phone,
    }),
  );
  return jsonDecode(response.body);
}
```

##### Logout
```dart
// POST /logout
Future<void> logout() async {
  await http.post(
    Uri.parse('$baseUrl/logout'),
    headers: headers,
  );
  // Clear stored session
}
```

##### Get Current User
```dart
// GET /user
Future<Map<String, dynamic>> getCurrentUser() async {
  final response = await http.get(
    Uri.parse('$baseUrl/user'),
    headers: headers,
  );
  return jsonDecode(response.body);
}
```

---

#### 2. Trip Management APIs

##### Create Trip
```dart
// POST /trips
Future<Map<String, dynamic>> createTrip({
  required String pickupAddress,
  required String destinationAddress,
  required String vehicleType,
  required double basePrice,
  required DateTime scheduledAt,
  double? pickupLat,
  double? pickupLng,
  double? destinationLat,
  double? destinationLng,
  String? description,
  String? notes,
}) async {
  final response = await http.post(
    Uri.parse('$baseUrl/trips'),
    headers: headers,
    body: jsonEncode({
      'pickup_address': pickupAddress,
      'destination_address': destinationAddress,
      'vehicle_type': vehicleType,
      'base_price': basePrice,
      'scheduled_at': scheduledAt.toIso8601String(),
      'pickup_lat': pickupLat,
      'pickup_lng': pickupLng,
      'destination_lat': destinationLat,
      'destination_lng': destinationLng,
      'description': description,
      'notes': notes,
    }),
  );
  return jsonDecode(response.body);
}
```

**Request:**
```json
{
  "pickup_address": "123 Main St, City",
  "pickup_lat": 40.7128,
  "pickup_lng": -74.0060,
  "destination_address": "456 Oak Ave, City",
  "destination_lat": 40.7589,
  "destination_lng": -73.9851,
  "vehicle_type": "sedan",
  "base_price": 25.50,
  "scheduled_at": "2024-12-25T10:00:00Z",
  "description": "Airport pickup",
  "notes": "Please call when you arrive"
}
```

**Response:**
```json
{
  "success": true,
  "message": "Trip created successfully",
  "data": {
    "id": 1,
    "user_id": 1,
    "status": "pending",
    "pickup_address": "123 Main St, City",
    "destination_address": "456 Oak Ave, City",
    "vehicle_type": "sedan",
    "base_price": "25.50",
    "scheduled_at": "2024-12-25T10:00:00Z",
    "created_at": "2024-12-06T10:00:00Z"
  }
}
```

##### List User's Trips
```dart
// GET /trips
Future<List<Map<String, dynamic>>> getMyTrips({
  int page = 1,
  int perPage = 15,
}) async {
  final response = await http.get(
    Uri.parse('$baseUrl/trips?page=$page&per_page=$perPage'),
    headers: headers,
  );
  final data = jsonDecode(response.body);
  return List<Map<String, dynamic>>.from(data['data']);
}
```

##### Get Trip Details
```dart
// GET /trips/{id}
Future<Map<String, dynamic>> getTripDetails(int tripId) async {
  final response = await http.get(
    Uri.parse('$baseUrl/trips/$tripId'),
    headers: headers,
  );
  return jsonDecode(response.body)['data'];
}
```

##### Update Trip (Pending Only)
```dart
// PUT /trips/{id}
Future<Map<String, dynamic>> updateTrip(
  int tripId,
  Map<String, dynamic> updates,
) async {
  final response = await http.put(
    Uri.parse('$baseUrl/trips/$tripId'),
    headers: headers,
    body: jsonEncode(updates),
  );
  return jsonDecode(response.body);
}
```

##### Delete Trip (Pending Only)
```dart
// DELETE /trips/{id}
Future<void> deleteTrip(int tripId) async {
  await http.delete(
    Uri.parse('$baseUrl/trips/$tripId'),
    headers: headers,
  );
}
```

---

#### 3. Trip Offer APIs

##### View Offers for Trip
```dart
// GET /trips/{tripId}/offers
Future<List<Map<String, dynamic>>> getTripOffers(int tripId) async {
  final response = await http.get(
    Uri.parse('$baseUrl/trips/$tripId/offers'),
    headers: headers,
  );
  final data = jsonDecode(response.body);
  return List<Map<String, dynamic>>.from(data['data']);
}
```

**Response:**
```json
{
  "success": true,
  "message": "Offers retrieved successfully",
  "data": [
    {
      "id": 1,
      "trip_id": 1,
      "driver_id": 10,
      "vehicle_id": 5,
      "offered_price": "30.00",
      "notes": "I can pick you up early",
      "status": "pending",
      "expires_at": "2024-12-25T10:30:00Z",
      "driver": {
        "id": 10,
        "user_id": 15,
        "rating": 4.8,
        "total_trips": 120,
        "user": {
          "name": "Ahmed Ali",
          "phone": "+1234567890"
        }
      },
      "vehicle": {
        "id": 5,
        "type": "sedan",
        "make": "Toyota",
        "model": "Camry",
        "year": 2022,
        "color": "Black",
        "plate_number": "ABC-123"
      }
    }
  ]
}
```

##### Accept Offer
```dart
// POST /trips/{tripId}/accept-offer
Future<Map<String, dynamic>> acceptOffer(int tripId, int offerId) async {
  final response = await http.post(
    Uri.parse('$baseUrl/trips/$tripId/accept-offer'),
    headers: headers,
    body: jsonEncode({'offer_id': offerId}),
  );
  return jsonDecode(response.body);
}
```

**Request:**
```json
{
  "offer_id": 1
}
```

**Response:**
```json
{
  "success": true,
  "message": "Offer accepted successfully",
  "data": {
    "id": 1,
    "status": "accepted",
    "accepted_driver_id": 10,
    "accepted_vehicle_id": 5,
    "accepted_at": "2024-12-25T09:45:00Z"
  }
}
```

---

#### 4. Trip Action APIs

##### Start Trip
```dart
// POST /trips/{id}/start
Future<Map<String, dynamic>> startTrip(int tripId) async {
  final response = await http.post(
    Uri.parse('$baseUrl/trips/$tripId/start'),
    headers: headers,
  );
  return jsonDecode(response.body);
}
```

**Note:** Both user and accepted driver can start the trip.

##### Cancel Trip
```dart
// POST /trips/{id}/cancel
Future<Map<String, dynamic>> cancelTrip(
  int tripId, {
  String? reason,
}) async {
  final response = await http.post(
    Uri.parse('$baseUrl/trips/$tripId/cancel'),
    headers: headers,
    body: jsonEncode({
      'cancellation_reason': reason,
    }),
  );
  return jsonDecode(response.body);
}
```

**Request:**
```json
{
  "cancellation_reason": "Plans changed"
}
```

---

## Driver App - Trip Lifecycle

### Complete Driver Journey

```mermaid
stateDiagram-v2
    [*] --> Login: Open App
    Login --> RegisterDriver: First Time
    RegisterDriver --> VerifyDocuments: Submit Documents
    VerifyDocuments --> AddVehicle: Approved
    AddVehicle --> BrowseTrips: Vehicle Added
    
    Login --> BrowseTrips: Existing Driver
    BrowseTrips --> ViewTripDetails: Select Trip
    ViewTripDetails --> CreateOffer: Make Offer
    CreateOffer --> WaitAcceptance: Offer Pending
    WaitAcceptance --> OfferAccepted: User Accepts
    OfferAccepted --> StartTrip: Start Journey
    StartTrip --> CompleteTrip: Arrive Destination
    CompleteTrip --> [*]: Get Payment
    
    CreateOffer --> UpdateOffer: Modify Price
    WaitAcceptance --> WithdrawOffer: Cancel Offer
    WithdrawOffer --> BrowseTrips
```

### Driver App APIs

#### 1. Driver Registration & Management

##### Register as Driver
```dart
// POST /drivers/register
Future<Map<String, dynamic>> registerDriver({
  required String licenseNumber,
  required DateTime licenseExpiryDate,
  String? bio,
}) async {
  final response = await http.post(
    Uri.parse('$baseUrl/drivers/register'),
    headers: headers,
    body: jsonEncode({
      'license_number': licenseNumber,
      'license_expiry_date': licenseExpiryDate.toIso8601String(),
      'bio': bio,
    }),
  );
  return jsonDecode(response.body);
}
```

**Request:**
```json
{
  "license_number": "DL123456789",
  "license_expiry_date": "2027-12-31",
  "bio": "Experienced driver with 10 years"
}
```

**Response:**
```json
{
  "success": true,
  "message": "Driver registration successful",
  "data": {
    "id": 10,
    "user_id": 15,
    "license_number": "DL123456789",
    "status": "pending",
    "is_verified": false,
    "rating": 0,
    "total_trips": 0
  }
}
```

##### Upload Driver Documents
```dart
// POST /drivers/{id}/documents
Future<Map<String, dynamic>> uploadDocument({
  required int driverId,
  required String type, // 'license', 'id_card', 'vehicle_registration'
  required File documentFile,
  DateTime? expiryDate,
}) async {
  var request = http.MultipartRequest(
    'POST',
    Uri.parse('$baseUrl/drivers/$driverId/documents'),
  );
  
  request.headers.addAll(headers);
  request.fields['type'] = type;
  if (expiryDate != null) {
    request.fields['expiry_date'] = expiryDate.toIso8601String();
  }
  
  request.files.add(
    await http.MultipartFile.fromPath('document', documentFile.path),
  );
  
  final response = await request.send();
  final responseData = await response.stream.bytesToString();
  return jsonDecode(responseData);
}
```

##### Get Driver Profile
```dart
// GET /drivers/{id}
Future<Map<String, dynamic>> getDriverProfile(int driverId) async {
  final response = await http.get(
    Uri.parse('$baseUrl/drivers/$driverId'),
    headers: headers,
  );
  return jsonDecode(response.body)['data'];
}
```

---

#### 2. Vehicle Management

##### Add Vehicle
```dart
// POST /vehicles
Future<Map<String, dynamic>> addVehicle({
  required int driverId,
  required String type,
  required String make,
  required String model,
  required int year,
  required String color,
  required String plateNumber,
  bool isPrimary = false,
}) async {
  final response = await http.post(
    Uri.parse('$baseUrl/vehicles'),
    headers: headers,
    body: jsonEncode({
      'driver_id': driverId,
      'type': type,
      'make': make,
      'model': model,
      'year': year,
      'color': color,
      'plate_number': plateNumber,
      'is_primary': isPrimary,
    }),
  );
  return jsonDecode(response.body);
}
```

**Request:**
```json
{
  "driver_id": 10,
  "type": "sedan",
  "make": "Toyota",
  "model": "Camry",
  "year": 2022,
  "color": "Black",
  "plate_number": "ABC-123",
  "is_primary": true
}
```

**Response:**
```json
{
  "success": true,
  "message": "Vehicle created successfully",
  "data": {
    "id": 5,
    "driver_id": 10,
    "type": "sedan",
    "make": "Toyota",
    "model": "Camry",
    "year": 2022,
    "color": "Black",
    "plate_number": "ABC-123",
    "is_verified": false,
    "is_primary": true
  }
}
```

##### List Driver Vehicles
```dart
// GET /drivers/{driverId}/vehicles
Future<List<Map<String, dynamic>>> getDriverVehicles(int driverId) async {
  final response = await http.get(
    Uri.parse('$baseUrl/drivers/$driverId/vehicles'),
    headers: headers,
  );
  final data = jsonDecode(response.body);
  return List<Map<String, dynamic>>.from(data['data']);
}
```

##### Update Vehicle
```dart
// PUT /vehicles/{id}
Future<Map<String, dynamic>> updateVehicle(
  int vehicleId,
  Map<String, dynamic> updates,
) async {
  final response = await http.put(
    Uri.parse('$baseUrl/vehicles/$vehicleId'),
    headers: headers,
    body: jsonEncode(updates),
  );
  return jsonDecode(response.body);
}
```

##### Set Primary Vehicle
```dart
// POST /vehicles/{id}/set-primary
Future<Map<String, dynamic>> setPrimaryVehicle(int vehicleId) async {
  final response = await http.post(
    Uri.parse('$baseUrl/vehicles/$vehicleId/set-primary'),
    headers: headers,
  );
  return jsonDecode(response.body);
}
```

---

#### 3. Browse and Offer on Trips

##### Browse Available Trips
```dart
// GET /trips
// Driver sees pending trips they can offer on
Future<List<Map<String, dynamic>>> getAvailableTrips({
  int page = 1,
  int perPage = 15,
}) async {
  final response = await http.get(
    Uri.parse('$baseUrl/trips?page=$page&per_page=$perPage'),
    headers: headers,
  );
  final data = jsonDecode(response.body);
  return List<Map<String, dynamic>>.from(data['data']);
}
```

##### View Trip Details (Driver Perspective)
```dart
// GET /trips/{id}
Future<Map<String, dynamic>> getTripDetails(int tripId) async {
  final response = await http.get(
    Uri.parse('$baseUrl/trips/$tripId'),
    headers: headers,
  );
  return jsonDecode(response.body)['data'];
}
```

##### Create Offer
```dart
// POST /trips/{tripId}/offers
Future<Map<String, dynamic>> createOffer({
  required int tripId,
  required double offeredPrice,
  required int vehicleId,
  String? notes,
}) async {
  final response = await http.post(
    Uri.parse('$baseUrl/trips/$tripId/offers'),
    headers: headers,
    body: jsonEncode({
      'offered_price': offeredPrice,
      'vehicle_id': vehicleId,
      'notes': notes,
    }),
  );
  return jsonDecode(response.body);
}
```

**Request:**
```json
{
  "offered_price": 30.00,
  "vehicle_id": 5,
  "notes": "I can pick you up 10 minutes early"
}
```

**Response:**
```json
{
  "success": true,
  "message": "Offer created successfully",
  "data": {
    "id": 1,
    "trip_id": 1,
    "driver_id": 10,
    "vehicle_id": 5,
    "offered_price": "30.00",
    "notes": "I can pick you up 10 minutes early",
    "status": "pending",
    "expires_at": "2024-12-25T10:30:00Z",
    "created_at": "2024-12-25T10:00:00Z"
  }
}
```

##### Update Offer (Pending Only)
```dart
// PUT /trips/{tripId}/offers/{offerId}
Future<Map<String, dynamic>> updateOffer({
  required int tripId,
  required int offerId,
  double? offeredPrice,
  String? notes,
}) async {
  final response = await http.put(
    Uri.parse('$baseUrl/trips/$tripId/offers/$offerId'),
    headers: headers,
    body: jsonEncode({
      if (offeredPrice != null) 'offered_price': offeredPrice,
      if (notes != null) 'notes': notes,
    }),
  );
  return jsonDecode(response.body);
}
```

##### Withdraw Offer
```dart
// POST /trips/{tripId}/offers/{offerId}/withdraw
Future<Map<String, dynamic>> withdrawOffer({
  required int tripId,
  required int offerId,
}) async {
  final response = await http.post(
    Uri.parse('$baseUrl/trips/$tripId/offers/$offerId/withdraw'),
    headers: headers,
  );
  return jsonDecode(response.body);
}
```

##### View My Offers
```dart
// GET /trips/{tripId}/offers
Future<List<Map<String, dynamic>>> getMyOffers(int tripId) async {
  final response = await http.get(
    Uri.parse('$baseUrl/trips/$tripId/offers'),
    headers: headers,
  );
  final data = jsonDecode(response.body);
  return List<Map<String, dynamic>>.from(data['data']);
}
```

---

#### 4. Trip Execution (After Acceptance)

##### Start Trip
```dart
// POST /trips/{id}/start
Future<Map<String, dynamic>> startTrip(int tripId) async {
  final response = await http.post(
    Uri.parse('$baseUrl/trips/$tripId/start'),
    headers: headers,
  );
  return jsonDecode(response.body);
}
```

**Note:** Only accepted driver can start (or trip owner).

##### Complete Trip
```dart
// POST /trips/{id}/complete
Future<Map<String, dynamic>> completeTrip(int tripId) async {
  final response = await http.post(
    Uri.parse('$baseUrl/trips/$tripId/complete'),
    headers: headers,
  );
  return jsonDecode(response.body);
}
```

**Note:** Only accepted driver can complete the trip.

**Response:**
```json
{
  "success": true,
  "message": "Trip completed successfully",
  "data": {
    "id": 1,
    "status": "completed",
    "completed_at": "2024-12-25T11:30:00Z"
  }
}
```

##### Cancel Trip (Driver)
```dart
// POST /trips/{id}/cancel
Future<Map<String, dynamic>> cancelTrip(
  int tripId, {
  String? reason,
}) async {
  final response = await http.post(
    Uri.parse('$baseUrl/trips/$tripId/cancel'),
    headers: headers,
    body: jsonEncode({
      'cancellation_reason': reason,
    }),
  );
  return jsonDecode(response.body);
}
```

---

## Super Admin Web - Management

### Admin Dashboard Overview

```mermaid
graph TD
    A[Admin Login] --> B[Dashboard]
    B --> C[User Management]
    B --> D[Driver Management]
    B --> E[Trip Management]
    B --> F[Vehicle Management]
    B --> G[System Settings]
    
    C --> C1[List Users]
    C --> C2[Create User]
    C --> C3[Update Roles]
    C --> C4[Delete User]
    
    D --> D1[List Drivers]
    D --> D2[Verify Drivers]
    D --> D3[Verify Documents]
    D --> D4[Suspend/Activate]
    
    E --> E1[View All Trips]
    E --> E2[Trip Analytics]
    E --> E3[Cancel Trips]
    
    F --> F1[List Vehicles]
    F --> F2[Verify Vehicles]
    F --> F3[Manage Fleet]
```

### Admin APIs

#### 1. User Management

##### List All Users
```dart
// GET /users
Future<List<Map<String, dynamic>>> getAllUsers({
  int page = 1,
  int perPage = 20,
}) async {
  final response = await http.get(
    Uri.parse('$baseUrl/users?page=$page&per_page=$perPage'),
    headers: headers,
  );
  final data = jsonDecode(response.body);
  return List<Map<String, dynamic>>.from(data['data']);
}
```

##### Create User
```dart
// POST /users
Future<Map<String, dynamic>> createUser({
  required String name,
  required String email,
  required String password,
  String? phone,
  List<String> roles = const [],
}) async {
  final response = await http.post(
    Uri.parse('$baseUrl/users'),
    headers: headers,
    body: jsonEncode({
      'name': name,
      'email': email,
      'password': password,
      'phone': phone,
      'roles': roles,
    }),
  );
  return jsonDecode(response.body);
}
```

##### Update User
```dart
// PUT /users/{id}
Future<Map<String, dynamic>> updateUser(
  int userId,
  Map<String, dynamic> updates,
) async {
  final response = await http.put(
    Uri.parse('$baseUrl/users/$userId'),
    headers: headers,
    body: jsonEncode(updates),
  );
  return jsonDecode(response.body);
}
```

##### Update User Roles
```dart
// PUT /users/{id}/roles
Future<Map<String, dynamic>> updateUserRoles(
  int userId,
  List<String> roles,
) async {
  final response = await http.put(
    Uri.parse('$baseUrl/users/$userId/roles'),
    headers: headers,
    body: jsonEncode({'roles': roles}),
  );
  return jsonDecode(response.body);
}
```

**Request:**
```json
{
  "roles": ["user", "driver"]
}
```

##### Delete User
```dart
// DELETE /users/{id}
Future<void> deleteUser(int userId) async {
  await http.delete(
    Uri.parse('$baseUrl/users/$userId'),
    headers: headers,
  );
}
```

---

#### 2. Driver Management

##### List All Drivers
```dart
// GET /drivers
Future<List<Map<String, dynamic>>> getAllDrivers({
  int page = 1,
  int perPage = 20,
}) async {
  final response = await http.get(
    Uri.parse('$baseUrl/drivers?page=$page&per_page=$perPage'),
    headers: headers,
  );
  final data = jsonDecode(response.body);
  return List<Map<String, dynamic>>.from(data['data']);
}
```

##### Get Driver Details
```dart
// GET /drivers/{id}
Future<Map<String, dynamic>> getDriverDetails(int driverId) async {
  final response = await http.get(
    Uri.parse('$baseUrl/drivers/$driverId'),
    headers: headers,
  );
  return jsonDecode(response.body)['data'];
}
```

##### Verify Driver
```dart
// POST /drivers/{id}/verify
Future<Map<String, dynamic>> verifyDriver(int driverId) async {
  final response = await http.post(
    Uri.parse('$baseUrl/drivers/$driverId/verify'),
    headers: headers,
  );
  return jsonDecode(response.body);
}
```

##### Suspend/Activate Driver
```dart
// PUT /drivers/{id}
Future<Map<String, dynamic>> updateDriverStatus(
  int driverId,
  String status, // 'active', 'inactive', 'suspended'
) async {
  final response = await http.put(
    Uri.parse('$baseUrl/drivers/$driverId'),
    headers: headers,
    body: jsonEncode({'status': status}),
  );
  return jsonDecode(response.body);
}
```

##### Verify Driver Document
```dart
// POST /drivers/{driverId}/documents/{documentId}/verify
Future<Map<String, dynamic>> verifyDocument(
  int driverId,
  int documentId,
) async {
  final response = await http.post(
    Uri.parse('$baseUrl/drivers/$driverId/documents/$documentId/verify'),
    headers: headers,
  );
  return jsonDecode(response.body);
}
```

---

#### 3. Trip Management (Admin)

##### View All Trips
```dart
// GET /trips
Future<List<Map<String, dynamic>>> getAllTrips({
  int page = 1,
  int perPage = 20,
  String? status,
}) async {
  var url = '$baseUrl/trips?page=$page&per_page=$perPage';
  if (status != null) {
    url += '&status=$status';
  }
  
  final response = await http.get(
    Uri.parse(url),
    headers: headers,
  );
  final data = jsonDecode(response.body);
  return List<Map<String, dynamic>>.from(data['data']);
}
```

##### Delete Trip (Admin)
```dart
// DELETE /trips/{id}
Future<void> deleteTrip(int tripId) async {
  await http.delete(
    Uri.parse('$baseUrl/trips/$tripId'),
    headers: headers,
  );
}
```

---

#### 4. Vehicle Management (Admin)

##### List All Vehicles
```dart
// GET /vehicles
Future<List<Map<String, dynamic>>> getAllVehicles({
  int page = 1,
  int perPage = 20,
}) async {
  final response = await http.get(
    Uri.parse('$baseUrl/vehicles?page=$page&per_page=$perPage'),
    headers: headers,
  );
  final data = jsonDecode(response.body);
  return List<Map<String, dynamic>>.from(data['data']);
}
```

##### Verify Vehicle
```dart
// POST /vehicles/{id}/verify
Future<Map<String, dynamic>> verifyVehicle(int vehicleId) async {
  final response = await http.post(
    Uri.parse('$baseUrl/vehicles/$vehicleId/verify'),
    headers: headers,
  );
  return jsonDecode(response.body);
}
```

##### Delete Vehicle
```dart
// DELETE /vehicles/{id}
Future<void> deleteVehicle(int vehicleId) async {
  await http.delete(
    Uri.parse('$baseUrl/vehicles/$vehicleId'),
    headers: headers,
  );
}
```

---

## API Reference

### Base URL
```
Production: https://api.jeeteak.com/api/v1
Development: http://localhost:8000/api/v1
```

---

## Complete API Endpoints by Platform

### 📱 User App APIs

The User App uses the following endpoints for customers to request and manage trips.

#### Authentication (User)

| Method | Endpoint | Description | Used When |
|--------|----------|-------------|-----------|
| POST | `/auth/register` | Register new user account | First-time signup |
| POST | `/auth/login` | Login to user account | Every app launch (if not logged in) |
| POST | `/auth/logout` | Logout from account | User logs out |
| GET | `/auth/me` | Get current user profile | Load user data after login |
| POST | `/auth/forgot-password` | Request password reset link | User forgets password |
| POST | `/auth/reset-password` | Reset password with token | User clicks email link |

**Code Example:**
```dart
// User Registration
final response = await http.post(
  Uri.parse('$baseUrl/auth/register'),
  headers: headers,
  body: jsonEncode({
    'name': 'John Doe',
    'email': 'user@example.com',
    'password': 'password123',
    'password_confirmation': 'password123',
    'phone': '+1234567890',
  }),
);
```

---

#### Trip Management (User)

| Method | Endpoint | Description | Used When | Authorization |
|--------|----------|-------------|-----------|---------------|
| GET | `/trips` | List user's trips | View trip history, dashboard | User (own trips only) |
| POST | `/trips` | Create new trip | Request new trip | User |
| GET | `/trips/{id}` | Get trip details | View specific trip | Trip owner or related parties |
| PUT | `/trips/{id}` | Update trip | Edit pending trip details | Trip owner (pending only) |
| DELETE | `/trips/{id}` | Delete trip | Remove pending trip | Trip owner (pending only) |
| POST | `/trips/{id}/accept-offer` | Accept driver offer | Choose driver for trip | Trip owner (pending trip) |
| POST | `/trips/{id}/start` | Start trip | Begin trip journey | Trip owner or accepted driver |
| POST | `/trips/{id}/cancel` | Cancel trip | Cancel at any stage | Trip owner |

**Code Example:**
```dart
// Create Trip
final response = await http.post(
  Uri.parse('$baseUrl/trips'),
  headers: headers,
  body: jsonEncode({
    'pickup_address': '123 Main St',
    'pickup_lat': 40.7128,
    'pickup_lng': -74.0060,
    'destination_address': '456 Oak Ave',
    'destination_lat': 40.7589,
    'destination_lng': -73.9851,
    'vehicle_type': 'sedan',
    'base_price': 25.50,
    'scheduled_at': '2024-12-25T10:00:00Z',
  }),
);

// Accept Offer
await http.post(
  Uri.parse('$baseUrl/trips/$tripId/accept-offer'),
  headers: headers,
  body: jsonEncode({'offer_id': offerId}),
);
```

---

#### Trip Offers (User View)

| Method | Endpoint | Description | Used When | Authorization |
|--------|----------|-------------|-----------|---------------|
| GET | `/trips/{trip}/offers` | View offers for trip | Compare driver bids | Trip owner or accepted driver |
| GET | `/trips/{trip}/offers/{offer}` | Get specific offer details | View offer details | Trip owner or offer owner |

**Code Example:**
```dart
// Get Trip Offers
final response = await http.get(
  Uri.parse('$baseUrl/trips/$tripId/offers'),
  headers: headers,
);
final offers = jsonDecode(response.body)['data'];

// Filter active (non-expired) offers
final activeOffers = offers.where((offer) {
  if (offer['expires_at'] == null) return true;
  final expiresAt = DateTime.parse(offer['expires_at']);
  return DateTime.now().isBefore(expiresAt);
}).toList();
```

---

### 🚗 Driver App APIs

The Driver App uses these endpoints for drivers to manage their profile, vehicles, and accept trips.

#### Authentication (Driver)

| Method | Endpoint | Description | Used When |
|--------|----------|-------------|-----------|
| POST | `/driver/register` | Register driver account | First-time driver signup |
| POST | `/driver/login` | Login to driver account | Every app launch |
| POST | `/driver/logout` | Logout from account | Driver logs out |
| GET | `/driver/me` | Get current driver profile | Load driver data |
| POST | `/driver/forgot-password` | Request password reset | Forgot password |
| POST | `/driver/reset-password` | Reset password | Password recovery |

**Note:** Drivers first create a regular user account via `/auth/register`, then register as driver.

---

#### Driver Profile & Documents

| Method | Endpoint | Description | Used When | Authorization |
|--------|----------|-------------|-----------|---------------|
| GET | `/drivers` | List all drivers | - | Super Admin only |
| POST | `/drivers` | Create driver profile | - | Super Admin only |
| GET | `/drivers/{id}` | Get driver details | View profile, stats | Own profile or Super Admin |
| PUT | `/drivers/{id}` | Update driver profile | Update bio, license info | Own profile or Super Admin |
| DELETE | `/drivers/{id}` | Delete driver | Remove driver | Super Admin only |

**Code Example:**
```dart
// After login, check if user is driver
final userResponse = await http.get(
  Uri.parse('$baseUrl/auth/me'),
  headers: headers,
);
final user = jsonDecode(userResponse.body)['data'];

if (!user['roles'].contains('driver')) {
  // User is not a driver, show registration
  // POST to backend endpoint to create driver profile
}
```

---

#### Driver Documents

| Method | Endpoint | Description | Used When | Authorization |
|--------|----------|-------------|-----------|---------------|
| GET | `/drivers/{driver}/documents` | List driver documents | View uploaded docs | Own docs or Super Admin |
| POST | `/drivers/{driver}/documents` | Upload document | Submit license, ID, etc | Driver (own) or Super Admin |
| GET | `/drivers/{driver}/documents/{doc}` | Get document details | View specific doc | Own doc or Super Admin |
| PUT | `/drivers/{driver}/documents/{doc}` | Update document | Re-upload expired doc | Own doc or Super Admin |
| DELETE | `/drivers/{driver}/documents/{doc}` | Delete document | Remove document | Own doc or Super Admin |
| POST | `/drivers/{driver}/documents/{doc}/verify` | Verify document | Admin verifies | Super Admin only |
| GET | `/drivers/{driver}/documents/{doc}/download` | Download document | Download file | Own doc or Super Admin |

**Code Example:**
```dart
// Upload Driver License
var request = http.MultipartRequest(
  'POST',
  Uri.parse('$baseUrl/drivers/$driverId/documents'),
);

request.headers.addAll(headers);
request.fields['type'] = 'license';
request.fields['expiry_date'] = '2027-12-31';

request.files.add(
  await http.MultipartFile.fromPath('document', licenseFile.path),
);

final response = await request.send();
```

---

#### Vehicle Management (Driver)

| Method | Endpoint | Description | Used When | Authorization |
|--------|----------|-------------|-----------|---------------|
| GET | `/vehicles` | List all vehicles | View fleet | Own vehicles or Super Admin |
| POST | `/vehicles` | Add new vehicle | Register vehicle | Driver |
| GET | `/vehicles/{id}` | Get vehicle details | View vehicle info | Own vehicle or Super Admin |
| PUT | `/vehicles/{id}` | Update vehicle | Edit vehicle details | Own vehicle or Super Admin |
| DELETE | `/vehicles/{id}` | Delete vehicle | Remove vehicle | Own vehicle or Super Admin |
| POST | `/vehicles/{id}/verify` | Verify vehicle | Admin approves | Super Admin only |
| POST | `/vehicles/{id}/set-primary` | Set primary vehicle | Choose default | Own vehicle |
| GET | `/drivers/{driver}/vehicles` | List driver's vehicles | View own vehicles | Own vehicles or Super Admin |

**Code Example:**
```dart
// Add Vehicle
final response = await http.post(
  Uri.parse('$baseUrl/vehicles'),
  headers: headers,
  body: jsonEncode({
    'driver_id': driverId,
    'type': 'sedan',
    'make': 'Toyota',
    'model': 'Camry',
    'year': 2022,
    'color': 'Black',
    'plate_number': 'ABC-123',
    'is_primary': true,
  }),
);

// Set Primary Vehicle
await http.post(
  Uri.parse('$baseUrl/vehicles/$vehicleId/set-primary'),
  headers: headers,
);
```

---

#### Trip Management (Driver View)

| Method | Endpoint | Description | Used When | Authorization |
|--------|----------|-------------|-----------|---------------|
| GET | `/trips` | Browse available trips | Find trips to bid on | Driver (sees pending trips) |
| GET | `/trips/{id}` | View trip details | Check trip info before offering | Any authenticated user |
| POST | `/trips/{id}/start` | Start trip | Begin journey | Accepted driver only |
| POST | `/trips/{id}/complete` | Complete trip | Finish trip | Accepted driver only |
| POST | `/trips/{id}/cancel` | Cancel trip | Cancel as driver | Accepted driver |

**Code Example:**
```dart
// Browse Available Trips (Driver sees pending trips only)
final response = await http.get(
  Uri.parse('$baseUrl/trips'),
  headers: headers,
);

// Complete Trip
await http.post(
  Uri.parse('$baseUrl/trips/$tripId/complete'),
  headers: headers,
);
```

---

#### Trip Offers (Driver)

| Method | Endpoint | Description | Used When | Authorization |
|--------|----------|-------------|-----------|---------------|
| GET | `/trips/{trip}/offers` | View offers on trip | See competing offers | Trip owner or accepted driver |
| POST | `/trips/{trip}/offers` | Create offer | Bid on trip | Driver (verified) |
| GET | `/trips/{trip}/offers/{offer}` | Get offer details | View specific offer | Offer owner or trip owner |
| PUT | `/trips/{trip}/offers/{offer}` | Update offer | Change price/notes | Offer owner (pending only) |
| DELETE | `/trips/{trip}/offers/{offer}` | Delete offer | Hard delete | Offer owner or Super Admin |
| POST | `/trips/{trip}/offers/{offer}/withdraw` | Withdraw offer | Cancel bid | Offer owner (pending only) |

**Code Example:**
```dart
// Create Offer
final response = await http.post(
  Uri.parse('$baseUrl/trips/$tripId/offers'),
  headers: headers,
  body: jsonEncode({
    'offered_price': 30.00,
    'vehicle_id': vehicleId,
    'notes': 'I can pick you up 10 minutes early',
  }),
);

// Update Offer
await http.put(
  Uri.parse('$baseUrl/trips/$tripId/offers/$offerId'),
  headers: headers,
  body: jsonEncode({
    'offered_price': 28.00,
    'notes': 'Updated: Best price guarantee!',
  }),
);

// Withdraw Offer (Semantic Way)
await http.post(
  Uri.parse('$baseUrl/trips/$tripId/offers/$offerId/withdraw'),
  headers: headers,
);
```

---

### 👨‍💼 Super Admin Web APIs

The Super Admin Web uses these endpoints for platform management.

#### User Management (Super Admin)

| Method | Endpoint | Description | Used When |
|--------|----------|-------------|-----------|
| GET | `/users` | List all users | View user directory |
| POST | `/users` | Create user | Add new user |
| GET | `/users/{id}` | Get user details | View user profile |
| PUT | `/users/{id}` | Update user | Edit user info |
| DELETE | `/users/{id}` | Delete user | Remove user |

**Note:** All user management endpoints require `super_admin` role.

**Code Example:**
```dart
// List All Users
final response = await http.get(
  Uri.parse('$baseUrl/users?page=1&per_page=20'),
  headers: headers,
);

// Create User
await http.post(
  Uri.parse('$baseUrl/users'),
  headers: headers,
  body: jsonEncode({
    'name': 'New User',
    'email': 'newuser@example.com',
    'password': 'secure_password',
    'roles': ['user'],
  }),
);

// Update User Roles
await http.put(
  Uri.parse('$baseUrl/users/$userId'),
  headers: headers,
  body: jsonEncode({
    'roles': ['user', 'driver'],
  }),
);
```

---

#### Driver Management (Super Admin)

| Method | Endpoint | Description | Used When |
|--------|----------|-------------|-----------|
| GET | `/drivers` | List all drivers | View driver directory |
| POST | `/drivers` | Create driver | Add driver manually |
| GET | `/drivers/{id}` | Get driver details | Review driver application |
| PUT | `/drivers/{id}` | Update driver | Edit driver info, change status |
| DELETE | `/drivers/{id}` | Delete driver | Remove driver |
| POST | `/drivers/{id}/documents/{doc}/verify` | Verify document | Approve driver documents |

**Code Example:**
```dart
// List Pending Drivers
final response = await http.get(
  Uri.parse('$baseUrl/drivers?status=pending'),
  headers: headers,
);

// Verify Driver Document
await http.post(
  Uri.parse('$baseUrl/drivers/$driverId/documents/$docId/verify'),
  headers: headers,
);

// Suspend Driver
await http.put(
  Uri.parse('$baseUrl/drivers/$driverId'),
  headers: headers,
  body: jsonEncode({'status': 'suspended'}),
);
```

---

#### Vehicle Management (Super Admin)

| Method | Endpoint | Description | Used When |
|--------|----------|-------------|-----------|
| GET | `/vehicles` | List all vehicles | View fleet |
| GET | `/vehicles/{id}` | Get vehicle details | Review vehicle |
| POST | `/vehicles/{id}/verify` | Verify vehicle | Approve vehicle |
| DELETE | `/vehicles/{id}` | Delete vehicle | Remove vehicle |

**Code Example:**
```dart
// List Unverified Vehicles
final response = await http.get(
  Uri.parse('$baseUrl/vehicles?verified=false'),
  headers: headers,
);

// Verify Vehicle
await http.post(
  Uri.parse('$baseUrl/vehicles/$vehicleId/verify'),
  headers: headers,
);
```

---

#### Trip Management (Super Admin)

| Method | Endpoint | Description | Used When |
|--------|----------|-------------|-----------|
| GET | `/trips` | List all trips | View all platform trips |
| GET | `/trips/{id}` | Get trip details | Review specific trip |
| DELETE | `/trips/{id}` | Force cancel trip | Admin intervention |

**Code Example:**
```dart
// View All Trips
final response = await http.get(
  Uri.parse('$baseUrl/trips?page=1&status=all'),
  headers: headers,
);

// Force Cancel Stuck Trip
await http.delete(
  Uri.parse('$baseUrl/trips/$tripId'),
  headers: headers,
);
```

---

## API Endpoint Summary Table

### By HTTP Method

| Method | Total Endpoints | User App | Driver App | Super Admin |
|--------|----------------|----------|------------|-------------|
| GET | 23 | 6 | 12 | 15 |
| POST | 16 | 6 | 8 | 8 |
| PUT | 7 | 1 | 3 | 4 |
| DELETE | 6 | 1 | 2 | 5 |
| **Total** | **52** | **14** | **25** | **32** |

### By Category

| Category | Endpoints | Used By |
|----------|-----------|---------|
| Authentication | 12 | User App, Driver App |
| User Management | 5 | Super Admin |
| Driver Management | 6 | Driver App, Super Admin |
| Driver Documents | 7 | Driver App, Super Admin |
| Vehicle Management | 8 | Driver App, Super Admin |
| Trip Management | 9 | User App, Driver App, Super Admin |
| Trip Offers | 6 | User App, Driver App |

---

## Rate Limiting

All endpoints have rate limiting applied:

| Endpoint Pattern | Rate Limit | Window |
|-----------------|------------|---------|
| `/auth/register` | 5 requests | 1 minute |
| `/auth/login`, `/driver/login` | 5 requests | 1 minute |
| `/auth/forgot-password`, `/driver/forgot-password` | 3 requests | 1 minute |
| `/auth/reset-password`, `/driver/reset-password` | 3 requests | 1 minute |
| All other authenticated | 60 requests | 1 minute |

**Flutter Implementation:**
```dart
class RateLimitException implements Exception {
  final String message;
  final int retryAfter; // seconds
  
  RateLimitException(this.message, this.retryAfter);
}

// Handle 429 response
if (response.statusCode == 429) {
  final retryAfter = int.parse(
    response.headers['retry-after'] ?? '60'
  );
  throw RateLimitException(
    'Rate limit exceeded. Try again later.',
    retryAfter,
  );
}
```

---

## Vehicle Types
```dart
enum VehicleType {
  sedan,
  suv,
  truck,
  van,
  motorcycle,
  coupe,
  hatchback,
  convertible,
}
```

## Trip Status
```dart
enum TripStatus {
  pending,    // Trip created, waiting for offers
  accepted,   // Offer accepted, trip assigned to driver
  started,    // Trip in progress
  completed,  // Trip successfully completed
  cancelled,  // Trip cancelled by user or driver
}
```

## Offer Status
```dart
enum OfferStatus {
  pending,    // Offer submitted, awaiting user decision
  accepted,   // Offer accepted by user
  rejected,   // Offer rejected (another offer was accepted)
  withdrawn,  // Offer withdrawn by driver or auto-expired
}
```

## Driver Status
```dart
enum DriverStatus {
  pending,    // Registration submitted, awaiting verification
  active,     // Verified and can accept trips
  inactive,   // Verified but not currently accepting trips
  suspended,  // Suspended by admin
  rejected,   // Registration rejected
}
```

---

## Error Handling
```dart
enum TripStatus {
  pending,    // Trip created, waiting for offers
  accepted,   // Offer accepted, trip assigned to driver
  started,    // Trip in progress
  completed,  // Trip successfully completed
  cancelled,  // Trip cancelled by user or driver
}
```

### Offer Status
```dart
enum OfferStatus {
  pending,    // Offer submitted, awaiting user decision
  accepted,   // Offer accepted by user
  rejected,   // Offer rejected (another offer was accepted)
  withdrawn,  // Offer withdrawn by driver or auto-expired
}
```

### Driver Status
```dart
enum DriverStatus {
  pending,    // Registration submitted, awaiting verification
  active,     // Verified and can accept trips
  inactive,   // Verified but not currently accepting trips
  suspended,  // Suspended by admin
  rejected,   // Registration rejected
}
```

---

## Error Handling

### Standard Error Response
```json
{
  "success": false,
  "message": "Error message in selected language",
  "errors": {
    "field_name": ["Validation error message"]
  }
}
```

### HTTP Status Codes

| Code | Meaning | When |
|------|---------|------|
| 200 | OK | Request successful |
| 201 | Created | Resource created |
| 204 | No Content | Delete successful |
| 401 | Unauthorized | Not logged in |
| 403 | Forbidden | No permission |
| 404 | Not Found | Resource doesn't exist |
| 422 | Validation Error | Invalid data |
| 429 | Too Many Requests | Rate limit exceeded |
| 500 | Server Error | Backend error |

### Flutter Error Handling Example
```dart
Future<Map<String, dynamic>> makeRequest() async {
  try {
    final response = await http.post(/* ... */);
    
    if (response.statusCode == 200 || response.statusCode == 201) {
      return jsonDecode(response.body);
    } else if (response.statusCode == 401) {
      // Redirect to login
      throw UnauthorizedException('Please login');
    } else if (response.statusCode == 422) {
      // Show validation errors
      final errors = jsonDecode(response.body)['errors'];
      throw ValidationException(errors);
    } else {
      // Generic error
      final message = jsonDecode(response.body)['message'];
      throw ApiException(message);
    }
  } catch (e) {
    rethrow;
  }
}
```

---

## Best Practices

### 1. Session Management

```dart
class ApiService {
  static CookieJar? _cookieJar;
  
  static Future<void> initializeCookies() async {
    _cookieJar = CookieJar();
  }
  
  static Future<void> clearSession() async {
    await _cookieJar?.deleteAll();
  }
}
```

### 2. Localization

```dart
// Set language header based on user preference
String getCurrentLanguage() {
  // Get from user settings
  return Localizations.localeOf(context).languageCode; // 'en' or 'ar'
}

Map<String, String> getHeaders() {
  return {
    'Accept': 'application/json',
    'Content-Type': 'application/json',
    'Accept-Language': getCurrentLanguage(),
  };
}
```

### 3. Polling for Updates

```dart
// Poll for trip updates every 5 seconds
Timer? _tripUpdateTimer;

void startPollingTripUpdates(int tripId) {
  _tripUpdateTimer = Timer.periodic(
    Duration(seconds: 5),
    (timer) async {
      final trip = await getTripDetails(tripId);
      // Update UI with new trip status
      if (trip['status'] == 'completed' || trip['status'] == 'cancelled') {
        timer.cancel();
      }
    },
  );
}

void stopPollingTripUpdates() {
  _tripUpdateTimer?.cancel();
}
```

### 4. Offer Expiration Handling

```dart
// Check if offer is expired
bool isOfferExpired(Map<String, dynamic> offer) {
  if (offer['expires_at'] == null) return false;
  
  final expiresAt = DateTime.parse(offer['expires_at']);
  return DateTime.now().isAfter(expiresAt);
}

// Filter active offers
List<Map<String, dynamic>> getActiveOffers(List<Map<String, dynamic>> offers) {
  return offers.where((offer) {
    return offer['status'] == 'pending' && !isOfferExpired(offer);
  }).toList();
}
```

### 5. Pagination

```dart
class PaginatedList<T> {
  List<T> items = [];
  int currentPage = 1;
  bool hasMore = true;
  bool isLoading = false;
  
  Future<void> loadMore(Future<List<T>> Function(int page) fetcher) async {
    if (isLoading || !hasMore) return;
    
    isLoading = true;
    try {
      final newItems = await fetcher(currentPage);
      items.addAll(newItems);
      currentPage++;
      hasMore = newItems.isNotEmpty;
    } finally {
      isLoading = false;
    }
  }
  
  void reset() {
    items.clear();
    currentPage = 1;
    hasMore = true;
  }
}
```

---

## Quick Reference

### User App Flow
1. Login → `POST /login`
2. Create Trip → `POST /trips`
3. View Offers → `GET /trips/{id}/offers`
4. Accept Offer → `POST /trips/{id}/accept-offer`
5. Start Trip → `POST /trips/{id}/start`
6. Cancel (if needed) → `POST /trips/{id}/cancel`

### Driver App Flow
1. Login → `POST /login`
2. Register as Driver → `POST /drivers/register`
3. Add Vehicle → `POST /vehicles`
4. Browse Trips → `GET /trips`
5. Create Offer → `POST /trips/{id}/offers`
6. Wait for Acceptance (poll trip status)
7. Start Trip → `POST /trips/{id}/start`
8. Complete Trip → `POST /trips/{id}/complete`

### Admin Web Flow
1. Login → `POST /login`
2. View Dashboard → `GET /users`, `GET /drivers`, `GET /trips`
3. Verify Drivers → `POST /drivers/{id}/verify`
4. Verify Vehicles → `POST /vehicles/{id}/verify`
5. Manage Users → CRUD operations on `/users`

---

## Support & Resources

- **Swagger Documentation:** `/api/documentation`
- **API Base URL:** `https://api.jeeteak.com/api/v1`
- **Support Email:** support@jeeteak.com

---

**Version:** 1.0  
**Last Updated:** December 6, 2025  
**Status:** Production Ready ✅

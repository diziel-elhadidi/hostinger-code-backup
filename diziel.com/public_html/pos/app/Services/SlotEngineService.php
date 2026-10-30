<?php

namespace App\Services;

use App\Models\Reservation;
use App\Models\ReservationException;
use App\Models\ReservationWorkingHour;
use App\Models\Vendor;
use Carbon\Carbon;
use Illuminate\Support\Collection;

class SlotEngineService
{
    /**
     * Generate time slots for a given vendor and date.
     *
     * Returns an array of:
     *   [
     *     'time'            => '18:00',
     *     'time_formatted'  => '6:00 PM',
     *     'available'       => true,
     *     'guests_remaining'=> 20,
     *   ]
     *
     * Returns empty array if the date is closed or outside booking window.
     */
    public function generateSlots(Vendor $vendor, Carbon $date, int $guests = 1): array
    {
        $tz   = $vendor->timezone ?? 'UTC';
        $now  = Carbon::now($tz);
        $today = Carbon::today($tz);

        // Date must be >= today
        if ($date->lt($today)) {
            return [];
        }

        // Check lead time — slots earlier than (now + lead_time_hours) are unavailable on today
        $leadTimeHours = $vendor->reservation_lead_time_hours ?? 1;

        // Check max future days
        $maxFutureDays = $vendor->reservation_max_future_days ?? 90;
        if ($date->diffInDays($today) > $maxFutureDays) {
            return [];
        }

        // --- Check exception first ---
        $exception = ReservationException::where('vendor_id', $vendor->id)
            ->whereDate('date', $date->toDateString())
            ->first();

        if ($exception && $exception->is_closed) {
            return [];
        }

        // --- Working hours for this day_of_week ---
        $dayOfWeek = (int) $date->dayOfWeek; // 0=Sunday … 6=Saturday
        $workingHour = ReservationWorkingHour::where('vendor_id', $vendor->id)
            ->where('day_of_week', $dayOfWeek)
            ->first();

        // Use exception custom hours if available, else use working hours
        if ($exception && ! $exception->is_closed && $exception->opening_time) {
            $openingTime  = $exception->opening_time;
            $closingTime  = $exception->closing_time;
            $maxGuestsPerSlot = $workingHour?->max_guests_per_slot ?? null;
        } elseif ($workingHour) {
            if (! $workingHour->is_open || ! $workingHour->opening_time) {
                return [];
            }
            $openingTime  = $workingHour->opening_time;
            $closingTime  = $workingHour->closing_time;
            $maxGuestsPerSlot = $workingHour->max_guests_per_slot ?? null;
        } else {
            // No working hours configured — closed
            return [];
        }

        $slotIntervalMinutes = $vendor->reservation_slot_interval ?? 30;
        $prepBuffer          = $vendor->reservation_preparation_buffer ?? 0;

        // Build slot list
        [$openH, $openM]  = explode(':', substr($openingTime, 0, 5));
        [$closeH, $closeM] = explode(':', substr($closingTime, 0, 5));

        $cursor     = $date->copy()->setTime((int)$openH, (int)$openM, 0);
        $closingMoment = $date->copy()->setTime((int)$closeH, (int)$closeM, 0);
        $effectiveStep = $slotIntervalMinutes + $prepBuffer;

        // Pre-fetch reservations for this date to avoid N+1
        $reservationsOnDate = Reservation::where('vendor_id', $vendor->id)
            ->whereDate('reservation_date', $date->toDateString())
            ->whereNotIn('status', ['cancelled', 'no_show'])
            ->get(['reservation_time', 'guests_count']);

        $guestsBySlot = $reservationsOnDate->groupBy(fn ($r) => substr($r->reservation_time, 0, 5))
            ->map(fn (Collection $group) => $group->sum('guests_count'));

        $slots = [];

        while ($cursor->lt($closingMoment)) {
            $timeKey = $cursor->format('H:i');

            // Lead time check on today
            $available = true;
            if ($date->isSameDay($today)) {
                $cutoff = $now->copy()->addHours($leadTimeHours);
                if ($cursor->lte($cutoff)) {
                    $available = false;
                }
            }

            $guestsBooked   = (int)($guestsBySlot[$timeKey] ?? 0);
            $guestsRemaining = $maxGuestsPerSlot !== null
                ? max(0, $maxGuestsPerSlot - $guestsBooked)
                : PHP_INT_MAX;

            if ($available && $maxGuestsPerSlot !== null && $guestsBooked + $guests > $maxGuestsPerSlot) {
                $available = false;
            }

            $slots[] = [
                'time'             => $timeKey,
                'time_formatted'   => $cursor->format('g:i A'),
                'available'        => $available,
                'guests_remaining' => $guestsRemaining === PHP_INT_MAX ? null : $guestsRemaining,
            ];

            $cursor->addMinutes($effectiveStep);
        }

        return $slots;
    }

    /**
     * For a full month, return which dates are completely closed
     * (so the calendar can grey them out quickly without per-date slot generation).
     */
    public function getClosedDatesInMonth(Vendor $vendor, int $year, int $month): array
    {
        $tz    = $vendor->timezone ?? 'UTC';
        $today = Carbon::today($tz);
        $maxFutureDays = $vendor->reservation_max_future_days ?? 90;

        // Build a map of day_of_week → is_open
        $workingHours = ReservationWorkingHour::where('vendor_id', $vendor->id)->get();
        $openDays = $workingHours->pluck('is_open', 'day_of_week')->toArray();

        // Exceptions for this month
        $exceptions = ReservationException::where('vendor_id', $vendor->id)
            ->whereYear('date', $year)
            ->whereMonth('date', $month)
            ->get()
            ->keyBy(fn ($e) => Carbon::parse($e->date)->toDateString());

        $daysInMonth = Carbon::createFromDate($year, $month, 1)->daysInMonth;
        $closed = [];

        for ($day = 1; $day <= $daysInMonth; $day++) {
            $date    = Carbon::createFromDate($year, $month, $day, $tz);
            $dateStr = $date->toDateString();

            if ($date->lt($today)) {
                $closed[] = $dateStr;
                continue;
            }

            if ($date->diffInDays($today) > $maxFutureDays) {
                $closed[] = $dateStr;
                continue;
            }

            // Exception overrides
            if (isset($exceptions[$dateStr])) {
                $ex = $exceptions[$dateStr];
                if ($ex->is_closed) {
                    $closed[] = $dateStr;
                }
                continue;
            }

            // Working hours
            $dow = (int) $date->dayOfWeek;
            if (! ($openDays[$dow] ?? false)) {
                $closed[] = $dateStr;
            }
        }

        return $closed;
    }
}

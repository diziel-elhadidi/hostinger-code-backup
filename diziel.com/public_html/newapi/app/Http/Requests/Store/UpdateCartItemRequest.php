<?php

namespace App\Http\Requests\Store;

use App\Models\CartItem;
use Illuminate\Foundation\Http\FormRequest;

class UpdateCartItemRequest extends FormRequest
{
    public function authorize(): bool
    {
        $item = $this->route('cartItem');
        if (! $item instanceof CartItem) {
            return false;
        }

        $item->loadMissing('cart');

        return $item->cart !== null && $item->cart->user_id === $this->user()?->id;
    }

    /**
     * @return array<string, \Illuminate\Contracts\Validation\ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'quantity' => ['required', 'integer', 'min:1', 'max:9999'],
        ];
    }
}

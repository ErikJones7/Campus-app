-- The seller's own checks (photo folder, account in good standing) ran on every change to a listing,
-- so reporting, taking down or ban-hiding one with a photo failed. Run them only when the listing itself is edited.
drop trigger if exists listings_prepare on public.listings;
create trigger listings_prepare before insert or update of seller_id, school_id, title, description, category, condition,
  price_cents, pickup, class_group_id, image_paths, status, expires_at
  on public.listings for each row execute function public.prepare_listing();

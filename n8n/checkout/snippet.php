/**
 * Static OS: lets our own login read the Checkout follow-up list (plugin "Static Checkout Steps"), so customers who
 * did not finish the checkout appear in Leads in Static OS. It only reads. Turn this snippet off to stop it.
 *
 * GET /wp-json/static-os/v1/checkout-followup?known=<hash of the last answer>
 */
add_action( 'rest_api_init', function () {
	register_rest_route( 'static-os/v1', '/checkout-followup', array(
		'methods'             => 'GET',
		'permission_callback' => function () {
			return current_user_can( 'manage_woocommerce' );
		},
		'callback'            => function ( $request ) {
			global $wpdb;
			nocache_headers();
			do_action( 'litespeed_control_set_nocache', 'static-os checkout follow-up' );
			$table = $wpdb->prefix . 'sco_followup';
			if ( $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $wpdb->esc_like( $table ) ) ) !== $table ) {
				return new WP_Error( 'no_list', 'The Checkout follow-up list was not found.', array( 'status' => 404 ) );
			}
			// The same wait as the plugin's own page: the customer may still be ordering.
			$idle = defined( 'SCO_Followup::IDLE_MINUTES' ) ? (int) constant( 'SCO_Followup::IDLE_MINUTES' ) : 15;
			$due  = gmdate( 'Y-m-d H:i:s', time() - $idle * MINUTE_IN_SECONDS );
			$open = $wpdb->get_results( $wpdb->prepare( "SELECT id, last_seen, name, email, phone, phone_key, address, method, items, total, followed_up FROM {$table} WHERE order_id = 0 AND last_seen < %s ORDER BY last_seen, id LIMIT 2000", $due ), ARRAY_A );
			$done = $wpdb->get_results( "SELECT id, order_id FROM {$table} WHERE order_id > 0 ORDER BY id DESC LIMIT 2000", ARRAY_A );
			if ( $wpdb->last_error ) {
				return new WP_Error( 'read_failed', 'The Checkout follow-up list could not be read.', array( 'status' => 500 ) );
			}
			$hash = md5( wp_json_encode( array( array_map( function ( $r ) {
				return array( $r['id'], $r['last_seen'] );
			}, $open ), $done ) ) );
			if ( $hash === (string) $request->get_param( 'known' ) ) {
				return array( 'same' => true, 'hash' => $hash );
			}
			return array( 'same' => false, 'hash' => $hash, 'open' => $open, 'ordered' => $done );
		},
	) );
} );

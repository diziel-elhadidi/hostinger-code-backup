import 'package:http/browser_client.dart';
import 'package:http/http.dart' as http;

/// The browser owns the cookies: `withCredentials` carries the session, and a
/// `Cookie` header is forbidden, so the browser would drop it silently.
http.Client makeHttpClient() => BrowserClient()..withCredentials = true;

const bool isWeb = true;

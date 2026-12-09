import 'package:http/http.dart' as http;

/// Mobile and desktop: the app sends the session cookie itself.
http.Client makeHttpClient() => http.Client();

/// True only in a browser build, where the browser owns the cookies.
const bool isWeb = false;

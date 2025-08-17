import React from 'react';
import './ErrorBoundary.css';

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { 
      hasError: false, 
      error: null, 
      errorInfo: null 
    };
  }

  static getDerivedStateFromError(error) {
    // Update state so the next render will show the fallback UI
    return { hasError: true };
  }

  componentDidCatch(error, errorInfo) {
    // Log the error
    console.error('ErrorBoundary caught an error:', error, errorInfo);
    
    this.setState({
      error,
      errorInfo
    });

    // Report error to monitoring service if available
    if (window.gtag) {
      window.gtag('event', 'exception', {
        description: error.toString(),
        fatal: false
      });
    }
  }

  handleReload = () => {
    window.location.reload();
  };

  handleReset = () => {
    this.setState({ 
      hasError: false, 
      error: null, 
      errorInfo: null 
    });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="error-boundary">
          <div className="error-content">
            <div className="error-icon">⚠️</div>
            <h1>Oops! Something went wrong</h1>
            <p className="error-message">
              The AI Avatar application encountered an unexpected error. 
              This could be due to a temporary issue or a problem with your connection.
            </p>
            
            <div className="error-actions">
              <button 
                className="primary-button"
                onClick={this.handleReload}
              >
                🔄 Reload Application
              </button>
              <button 
                className="secondary-button"
                onClick={this.handleReset}
              >
                ↩️ Try Again
              </button>
            </div>

            <details className="error-details">
              <summary>Technical Details (for developers)</summary>
              <div className="error-stack">
                <h3>Error:</h3>
                <pre>{this.state.error && this.state.error.toString()}</pre>
                
                <h3>Component Stack:</h3>
                <pre>{this.state.errorInfo.componentStack}</pre>
                
                <h3>Error Stack:</h3>
                <pre>{this.state.error && this.state.error.stack}</pre>
              </div>
            </details>

            <div className="error-help">
              <h3>Troubleshooting Tips:</h3>
              <ul>
                <li>🎤 Check if your microphone is properly connected and permissions are granted</li>
                <li>🌐 Ensure you have a stable internet connection</li>
                <li>🔊 Verify your speakers/headphones are working</li>
                <li>🔄 Try refreshing the page or restarting your browser</li>
                <li>📱 For mobile devices, try switching between WiFi and cellular data</li>
              </ul>
            </div>

            <div className="error-support">
              <p>If the problem persists, please contact support with the technical details above.</p>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

// Functional component wrapper with hooks
export const ErrorBoundaryWrapper = ({ children, fallback }) => {
  return (
    <ErrorBoundary fallback={fallback}>
      {children}
    </ErrorBoundary>
  );
};

export default ErrorBoundary;

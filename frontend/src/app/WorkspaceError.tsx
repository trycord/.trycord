import { Component, type ReactNode } from 'react';
import { Link } from '../ui/Link';

export class WorkspaceError extends Component<{ children: ReactNode; path: string },{failed:boolean; path:string}> {
  state={failed:false,path:this.props.path};
  static getDerivedStateFromError(){ return {failed:true}; }
  static getDerivedStateFromProps(props:{path:string},state:{path:string}){
    return props.path===state.path ? null : {path:props.path,failed:false};
  }
  render(){
    return !this.state.failed ? this.props.children : <section role="alert" className="tb-page">
      <h1>Couldn’t open this workspace</h1>
      <p>Your other workspaces are still available.</p>
      <button className="ui-button" type="button" onClick={()=>this.setState({failed:false})}>Try again</button>
      <Link to="/" className="ui-button ui-button--quiet">Go to Trycord Home</Link>
    </section>;
  }
}
